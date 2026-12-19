import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// Dernier manque de PRE-F03 (gap-matrix) : une remontée de terrain sans
// incident formel, pouvant être soumise anonymement et éventuellement
// escaladée vers un vrai Incident. Les règles pures sont couvertes par
// tests/unit/safety-observations.test.ts ; ce fichier vérifie
// l'intégration avec de vraies données Prisma.

const suffix = `test-${Date.now()}`;
let org: { id: string };
let reporter: { id: string };
let incident: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Safety Obs Org ${suffix}`, slug: `safety-obs-org-${suffix}` } });
  reporter = await db.user.create({
    data: { email: `reporter-${suffix}@preuvia.test`, name: "Rapporteur Test", organizationId: org.id, role: "EMPLOYEE" },
  });
  incident = await db.incident.create({
    data: { organizationId: org.id, type: "NEAR_MISS", title: "Presque-chute", description: "Test", occurredAt: new Date() },
  });
});

afterAll(async () => {
  await db.safetyObservation.deleteMany({ where: { organizationId: org.id } });
  await db.incident.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("SafetyObservation — intégration Prisma", () => {
  it("se crée avec un auteur identifié quand elle n'est pas anonyme", async () => {
    const obs = await db.safetyObservation.create({
      data: { organizationId: org.id, description: "Sol glissant près du quai 2", reportedById: reporter.id },
    });
    expect(obs.status).toBe("OPEN");
    expect(obs.reportedById).toBe(reporter.id);
    expect(obs.anonymous).toBe(false);
    await db.safetyObservation.delete({ where: { id: obs.id } });
  });

  it("une remontée anonyme ne conserve aucun identifiant d'auteur en base", async () => {
    const obs = await db.safetyObservation.create({
      data: { organizationId: org.id, description: "Comportement imprudent observé", anonymous: true, reportedById: null },
    });
    expect(obs.reportedById).toBeNull();
    await db.safetyObservation.delete({ where: { id: obs.id } });
  });

  it("peut être escaladée vers un incident réel, en conservant le lien", async () => {
    const obs = await db.safetyObservation.create({
      data: { organizationId: org.id, description: "Situation justifiant une enquête" },
    });
    const escalated = await db.safetyObservation.update({
      where: { id: obs.id },
      data: { status: "ESCALATED", escalatedIncidentId: incident.id },
    });
    expect(escalated.escalatedIncidentId).toBe(incident.id);

    const reloaded = await db.safetyObservation.findUniqueOrThrow({
      where: { id: obs.id },
      include: { escalatedIncident: { select: { title: true } } },
    });
    expect(reloaded.escalatedIncident?.title).toBe("Presque-chute");

    await db.safetyObservation.delete({ where: { id: obs.id } });
  });

  it("si l'incident lié est supprimé, le lien est mis à null plutôt que de bloquer la suppression", async () => {
    const localIncident = await db.incident.create({
      data: { organizationId: org.id, type: "NEAR_MISS", title: "Incident jetable", description: "Test", occurredAt: new Date() },
    });
    const obs = await db.safetyObservation.create({
      data: { organizationId: org.id, description: "Escaladée puis incident supprimé", status: "ESCALATED", escalatedIncidentId: localIncident.id },
    });

    await db.incident.delete({ where: { id: localIncident.id } });

    const reloaded = await db.safetyObservation.findUniqueOrThrow({ where: { id: obs.id } });
    expect(reloaded.escalatedIncidentId).toBeNull();

    await db.safetyObservation.delete({ where: { id: obs.id } });
  });

  it("refuse la suppression de l'organisation tant qu'une remontée lui est rattachée", async () => {
    const localOrg = await db.organization.create({ data: { name: `Safety Obs Org B ${suffix}`, slug: `safety-obs-org-b-${suffix}` } });
    const obs = await db.safetyObservation.create({ data: { organizationId: localOrg.id, description: "Bloquante" } });

    await expect(db.organization.delete({ where: { id: localOrg.id } })).rejects.toThrow();

    await db.safetyObservation.delete({ where: { id: obs.id } });
    await db.organization.delete({ where: { id: localOrg.id } });
  });
});
