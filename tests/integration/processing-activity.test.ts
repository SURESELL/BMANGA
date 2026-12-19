import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { canActivateProcessingActivity, canTransitionProcessingActivityStatus } from "@/lib/gdpr";

// Registre des traitements RGPD (art. 30, CORE-16..21 du gap-matrix). Les
// règles pures sont couvertes par tests/unit/gdpr.test.ts ; ce fichier
// vérifie leur intégration avec de vraies données Prisma (valeurs `null`
// persistées, contrainte de clé étrangère vers Organization).

const suffix = `test-${Date.now()}`;
let org: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `GDPR Org ${suffix}`, slug: `gdpr-org-${suffix}` } });
});

afterAll(async () => {
  await db.processingActivity.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("ProcessingActivity (RGPD art. 30) — intégration Prisma", () => {
  it("se crée en brouillon avec des tableaux vides par défaut", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Gestion de la paie" },
    });
    expect(activity.status).toBe("DRAFT");
    expect(activity.dataCategories).toEqual([]);
    expect(activity.recipients).toEqual([]);
    expect(activity.crossBorderTransfer).toBe(false);
    expect(activity.purpose).toBeNull();

    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("canActivateProcessingActivity reflète correctement les valeurs null persistées", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Vidéosurveillance" },
    });
    expect(
      canActivateProcessingActivity({
        purpose: activity.purpose,
        dataSubjectCategories: activity.dataSubjectCategories,
        dataCategories: activity.dataCategories,
        retentionPeriod: activity.retentionPeriod,
        crossBorderTransfer: activity.crossBorderTransfer,
      }).allowed
    ).toBe(false);

    const completed = await db.processingActivity.update({
      where: { id: activity.id },
      data: {
        purpose: "Sécurité des locaux",
        dataSubjectCategories: "Salariés, visiteurs",
        dataCategories: ["image"],
        retentionPeriod: "30 jours",
      },
    });
    expect(
      canActivateProcessingActivity({
        purpose: completed.purpose,
        dataSubjectCategories: completed.dataSubjectCategories,
        dataCategories: completed.dataCategories,
        retentionPeriod: completed.retentionPeriod,
        crossBorderTransfer: completed.crossBorderTransfer,
      }).allowed
    ).toBe(true);

    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("empêche de revenir de ACTIVE à DRAFT une fois publié", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Vidéosurveillance", status: "ACTIVE" },
    });
    expect(canTransitionProcessingActivityStatus(activity.status, "DRAFT").allowed).toBe(false);
    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("refuse la suppression de l'organisation tant qu'un traitement lui est rattaché (contrainte de clé étrangère)", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Traitement bloquant" },
    });

    await expect(db.organization.delete({ where: { id: org.id } })).rejects.toThrow();

    await db.processingActivity.delete({ where: { id: activity.id } });
  });
});
