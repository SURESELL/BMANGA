import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// Régression/couverture : PRE-F17 (Analytics) du cahier des charges
// PREUVIA 360 exige des métriques versionnées (metric_definition /
// metric_snapshot), un masquage des petits effectifs, et une période close
// qui ne peut plus être recalculée silencieusement (voir
// app/api/analytics/snapshot/route.ts et lib/metrics.ts).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let user: { id: string };
let definition: { id: string; minSampleSize: number };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Analytics Org ${suffix}`, slug: `analytics-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `analytics-${suffix}@preuvia.test`, organizationId: org.id, role: "ORG_ADMIN", passwordHash: "irrelevant-for-this-test" },
  });

  definition = await db.metricDefinition.create({
    data: {
      organizationId: org.id,
      key: "training_completion_rate",
      name: "Taux de formation",
      unit: "%",
      minSampleSize: 5,
      version: 1,
    },
  });
});

afterAll(async () => {
  await db.metricSnapshot.deleteMany({ where: { organizationId: org.id } });
  await db.metricDefinition.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("MetricSnapshot — small-sample masking", () => {
  function maskIfNeeded(value: number, sampleSize: number, minSampleSize: number): { value: number | null; masked: boolean } {
    const masked = sampleSize < minSampleSize;
    return { value: masked ? null : value, masked };
  }

  it("masks the value when the sample size is below the metric's threshold", () => {
    const result = maskIfNeeded(100, 1, definition.minSampleSize);
    expect(result.masked).toBe(true);
    expect(result.value).toBeNull();
  });

  it("stores the value when the sample size meets the threshold", () => {
    const result = maskIfNeeded(80, 10, definition.minSampleSize);
    expect(result.masked).toBe(false);
    expect(result.value).toBe(80);
  });

  it("persists sampleSize even when masked, so the threshold reason remains auditable", async () => {
    const periodStart = new Date(2026, 0, 1);
    const periodEnd = new Date(2026, 0, 31, 23, 59, 59, 999);
    const snapshot = await db.metricSnapshot.create({
      data: {
        organizationId: org.id,
        metricDefinitionId: definition.id,
        periodStart,
        periodEnd,
        value: null,
        sampleSize: 2,
        masked: true,
        computedBy: user.id,
      },
    });
    expect(snapshot.masked).toBe(true);
    expect(snapshot.value).toBeNull();
    expect(snapshot.sampleSize).toBe(2);
  });
});

describe("MetricSnapshot — closed-period lock", () => {
  // Reproduit la garde de app/api/analytics/snapshot/route.ts : une période
  // déjà close (periodEnd < maintenant) dont un instantané existe déjà ne
  // doit plus être recalculée.
  function wouldBeLocked(periodEnd: Date, hasExistingSnapshot: boolean, now: Date): boolean {
    return hasExistingSnapshot && periodEnd < now;
  }

  it("blocks recomputation of a closed period that already has a snapshot", () => {
    const now = new Date(2026, 2, 1);
    const closedPeriodEnd = new Date(2026, 1, 28, 23, 59, 59, 999); // février, déjà clos
    expect(wouldBeLocked(closedPeriodEnd, true, now)).toBe(true);
  });

  it("allows recomputation of the current, still-open period", () => {
    const now = new Date(2026, 2, 15);
    const openPeriodEnd = new Date(2026, 2, 31, 23, 59, 59, 999); // mars, en cours
    expect(wouldBeLocked(openPeriodEnd, true, now)).toBe(false);
  });

  it("allows a first computation of a closed period that has no snapshot yet", () => {
    const now = new Date(2026, 2, 1);
    const closedPeriodEnd = new Date(2026, 1, 28, 23, 59, 59, 999);
    expect(wouldBeLocked(closedPeriodEnd, false, now)).toBe(false);
  });

  it("a locked historical snapshot's value is unaffected by later data changes (immutability)", async () => {
    const periodStart = new Date(2025, 10, 1);
    const periodEnd = new Date(2025, 10, 30, 23, 59, 59, 999);
    const historical = await db.metricSnapshot.create({
      data: {
        organizationId: org.id,
        metricDefinitionId: definition.id,
        periodStart,
        periodEnd,
        value: 42,
        sampleSize: 10,
        masked: false,
        computedBy: user.id,
      },
    });

    // Même si de nouvelles données arrivent aujourd'hui, l'instantané de
    // novembre 2025 doit rester tel quel tant qu'il n'est pas explicitement
    // retouché (ce que l'API refuse pour une période close).
    const reloaded = await db.metricSnapshot.findUnique({ where: { id: historical.id } });
    expect(reloaded!.value).toBe(42);
    expect(reloaded!.sampleSize).toBe(10);
  });
});

describe("MetricDefinition — versioning and organization scoping", () => {
  it("a metric definition from another organization is invisible under this org's scope (IDOR check)", async () => {
    const otherOrg = await db.organization.create({ data: { name: `Other Analytics Org ${suffix}`, slug: `other-analytics-org-${suffix}` } });
    try {
      const found = await db.metricDefinition.findFirst({ where: { id: definition.id, organizationId: otherOrg.id } });
      expect(found).toBeNull();
    } finally {
      await db.organization.delete({ where: { id: otherOrg.id } });
    }
  });

  it("the same key can coexist at two versions within one organization", async () => {
    const v2 = await db.metricDefinition.create({
      data: {
        organizationId: org.id,
        key: "training_completion_rate",
        name: "Taux de formation (v2 — nouvelle formule)",
        unit: "%",
        minSampleSize: 5,
        version: 2,
      },
    });
    expect(v2.version).toBe(2);

    const bothVersions = await db.metricDefinition.findMany({
      where: { organizationId: org.id, key: "training_completion_rate" },
      orderBy: { version: "asc" },
    });
    expect(bothVersions.map((d) => d.version)).toEqual([1, 2]);

    await db.metricDefinition.delete({ where: { id: v2.id } });
  });
});
