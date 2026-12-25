import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { runDueReportSchedules } from "@/lib/analytics-report";
import * as metrics from "@/lib/metrics";

// PRE-F17 du CDC PREUVIA 360 ("report_schedule") : envoi périodique
// automatisé des tableaux de bord. Couvre ici la logique métier
// (idempotence par période, calendrier inactif ignoré, aucun destinataire
// = rien à envoyer) — voir app/api/cron/analytics-reports/route.ts pour la
// protection par CRON_SECRET (testée en navigateur réel, pas ici).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let otherOrg: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Report Schedule Org ${suffix}`, slug: `report-schedule-org-${suffix}` } });
  otherOrg = await db.organization.create({ data: { name: `Inactive Schedule Org ${suffix}`, slug: `inactive-schedule-org-${suffix}` } });
});

afterAll(async () => {
  await db.metricSnapshot.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
  await db.metricDefinition.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
  await db.reportSchedule.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
  await db.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
  await db.$disconnect();
});

describe("runDueReportSchedules", () => {
  it("ignore un calendrier inactif", async () => {
    await db.reportSchedule.create({
      data: { organizationId: otherOrg.id, recipientEmails: ["someone@preuvia.test"], isActive: false },
    });

    const results = await runDueReportSchedules();
    expect(results.find((r) => r.organizationId === otherOrg.id)).toBeUndefined();
  });

  it("ne tente aucun envoi quand le calendrier n'a aucun destinataire", async () => {
    const schedule = await db.reportSchedule.create({
      data: { organizationId: org.id, recipientEmails: [], isActive: true },
    });

    const results = await runDueReportSchedules();
    const mine = results.find((r) => r.organizationId === org.id);
    expect(mine?.skipped).toBe("no-recipients");

    const reloaded = await db.reportSchedule.findUniqueOrThrow({ where: { id: schedule.id } });
    expect(reloaded.lastSentPeriodStart).toBeNull();
  });

  it("envoie (ou simule, sans RESEND_API_KEY en test) et marque la période comme traitée", async () => {
    await db.reportSchedule.update({
      where: { organizationId: org.id },
      data: { recipientEmails: ["admin@preuvia.test", "qhse@preuvia.test"] },
    });

    const results = await runDueReportSchedules();
    const mine = results.find((r) => r.organizationId === org.id);
    expect(mine?.skipped).toBeUndefined();
    expect(mine?.recipients).toBe(2);
    expect(mine!.sent + mine!.simulated).toBe(2);
    expect(mine?.failed).toBe(0);

    const reloaded = await db.reportSchedule.findUniqueOrThrow({ where: { organizationId: org.id } });
    expect(reloaded.lastSentAt).not.toBeNull();
    expect(reloaded.lastSentPeriodStart).not.toBeNull();
  });

  it("ne renvoie pas une deuxième fois pour la même période (idempotence)", async () => {
    const before = await db.reportSchedule.findUniqueOrThrow({ where: { organizationId: org.id } });

    const results = await runDueReportSchedules();
    const mine = results.find((r) => r.organizationId === org.id);
    expect(mine?.skipped).toBe("already-sent-this-period");

    const after = await db.reportSchedule.findUniqueOrThrow({ where: { organizationId: org.id } });
    expect(after.lastSentAt?.getTime()).toBe(before.lastSentAt?.getTime());
  });

  it("fige aussi l'instantané du mois en cours pour l'organisation traitée (réutilise computeAndPersistSnapshots)", async () => {
    const definitions = await db.metricDefinition.findMany({ where: { organizationId: org.id } });
    expect(definitions.length).toBeGreaterThan(0);
    const withSnapshot = await db.metricSnapshot.findFirst({
      where: { organizationId: org.id, metricDefinitionId: definitions[0].id },
    });
    expect(withSnapshot).not.toBeNull();
  });

  describe("isolation entre organisations", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("une organisation dont le calcul échoue n'empêche pas l'envoi aux autres organisations du lot", async () => {
      // Repart d'une période non traitée pour les deux organisations, pour
      // ne pas se heurter à l'idempotence posée par les tests précédents.
      await db.reportSchedule.updateMany({
        where: { organizationId: { in: [org.id, otherOrg.id] } },
        data: { lastSentAt: null, lastSentPeriodStart: null, isActive: true },
      });
      await db.reportSchedule.upsert({
        where: { organizationId: otherOrg.id },
        create: { organizationId: otherOrg.id, recipientEmails: ["autre-org@preuvia.test"], isActive: true },
        update: { recipientEmails: ["autre-org@preuvia.test"], isActive: true, lastSentAt: null, lastSentPeriodStart: null },
      });

      const real = metrics.computeAndPersistSnapshots;
      vi.spyOn(metrics, "computeAndPersistSnapshots").mockImplementation((organizationId, upToDate) => {
        if (organizationId === org.id) throw new Error("panne simulée pour cette organisation");
        return real(organizationId, upToDate);
      });

      const results = await runDueReportSchedules();

      const broken = results.find((r) => r.organizationId === org.id);
      expect(broken?.error).toBe("panne simulée pour cette organisation");
      expect(broken?.sent).toBe(0);

      const healthy = results.find((r) => r.organizationId === otherOrg.id);
      expect(healthy?.error).toBeUndefined();
      expect(healthy?.skipped).toBeUndefined();
      expect(healthy!.sent + healthy!.simulated).toBe(1);

      const reloadedHealthy = await db.reportSchedule.findUniqueOrThrow({ where: { organizationId: otherOrg.id } });
      expect(reloadedHealthy.lastSentPeriodStart).not.toBeNull();

      const reloadedBroken = await db.reportSchedule.findUniqueOrThrow({ where: { organizationId: org.id } });
      expect(reloadedBroken.lastSentPeriodStart).toBeNull();
    });
  });
});
