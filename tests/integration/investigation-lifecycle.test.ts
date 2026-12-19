import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { canCompleteInvestigation, hasActiveInvestigation } from "@/lib/investigations";

// PRE-F03 du gap-matrix : une enquête formelle (`Investigation`) distincte
// du simple champ texte `Incident.rootCauses`. Les règles de transition
// pures sont déjà couvertes par tests/unit/investigations.test.ts ; ce
// fichier vérifie leur intégration avec de vraies données Prisma
// (valeurs `null` renvoyées par la base, contraintes de clé étrangère,
// suppression en cascade).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let user: { id: string };
let incident: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Investigation Org ${suffix}`, slug: `investigation-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `investigator-${suffix}@preuvia.test`, name: "Enquêteur Test", organizationId: org.id, role: "SITE_MANAGER" },
  });
  incident = await db.incident.create({
    data: {
      organizationId: org.id,
      type: "ACCIDENT",
      title: "Chute depuis une échelle",
      description: "Chute de 1,5 m lors d'une opération de maintenance.",
      occurredAt: new Date(),
    },
  });
});

afterAll(async () => {
  await db.investigation.deleteMany({ where: { organizationId: org.id } });
  await db.incident.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("Investigation (PRE-F03) — intégration Prisma", () => {
  it("se crée rattachée à l'incident, à l'organisation et à l'enquêteur responsable", async () => {
    const inv = await db.investigation.create({
      data: { incidentId: incident.id, organizationId: org.id, leadInvestigatorId: user.id, method: "FIVE_WHYS" },
    });
    expect(inv.status).toBe("OPEN");
    expect(inv.leadInvestigatorId).toBe(user.id);

    const reloaded = await db.investigation.findUniqueOrThrow({
      where: { id: inv.id },
      include: { leadInvestigator: { select: { name: true } } },
    });
    expect(reloaded.leadInvestigator?.name).toBe("Enquêteur Test");

    await db.investigation.delete({ where: { id: inv.id } });
  });

  it("refuse un enquêteur responsable qui n'existe pas (contrainte de clé étrangère)", async () => {
    await expect(
      db.investigation.create({
        data: { incidentId: incident.id, organizationId: org.id, leadInvestigatorId: "inexistant-id" },
      })
    ).rejects.toThrow();
  });

  it("hasActiveInvestigation reflète correctement l'état réel persisté (dont les valeurs null)", async () => {
    const inv = await db.investigation.create({ data: { incidentId: incident.id, organizationId: org.id } });
    expect(inv.rootCauses).toBeNull();
    expect(inv.findings).toBeNull();

    const existing = await db.investigation.findMany({ where: { incidentId: incident.id }, select: { status: true } });
    expect(hasActiveInvestigation(existing)).toBe(true);

    // Les valeurs null (jamais renseignées) doivent être refusées pour la
    // complétion, exactement comme une chaîne vide en entrée.
    expect(canCompleteInvestigation({ rootCauses: inv.rootCauses, findings: inv.findings }).allowed).toBe(false);

    const completed = await db.investigation.update({
      where: { id: inv.id },
      data: { rootCauses: "Échelle non vérifiée avant usage", findings: "Procédure de contrôle absente", status: "CLOSED", closedAt: new Date() },
    });
    expect(canCompleteInvestigation({ rootCauses: completed.rootCauses, findings: completed.findings }).allowed).toBe(true);

    const afterClose = await db.investigation.findMany({ where: { incidentId: incident.id }, select: { status: true } });
    expect(hasActiveInvestigation(afterClose)).toBe(false);

    await db.investigation.delete({ where: { id: inv.id } });
  });

  it("la suppression de l'incident supprime ses enquêtes en cascade", async () => {
    const localIncident = await db.incident.create({
      data: {
        organizationId: org.id,
        type: "NEAR_MISS",
        title: "Presque-chute",
        description: "Test cascade",
        occurredAt: new Date(),
      },
    });
    const inv = await db.investigation.create({ data: { incidentId: localIncident.id, organizationId: org.id } });

    await db.incident.delete({ where: { id: localIncident.id } });

    const survivor = await db.investigation.findUnique({ where: { id: inv.id } });
    expect(survivor).toBeNull();
  });
});
