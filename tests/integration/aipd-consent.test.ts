import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { canActivateWithAipd } from "@/lib/aipd";
import { nextConsentVersionNumber } from "@/lib/consent";

// AIPD (art. 35) et consentement versionné — seuls manques restants sur
// CORE-16..21 une fois le registre des traitements déployé. Les règles
// pures sont couvertes par tests/unit/aipd.test.ts et
// tests/unit/consent.test.ts ; ce fichier vérifie leur intégration avec
// de vraies données Prisma (contrainte d'unicité, transaction de
// supersession, cascade de suppression).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let user: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `AIPD Org ${suffix}`, slug: `aipd-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `consent-${suffix}@preuvia.test`, name: "Salarié Test", organizationId: org.id, role: "EMPLOYEE" },
  });
});

afterAll(async () => {
  await db.consentRecord.deleteMany({ where: { user: { organizationId: org.id } } });
  await db.consentVersion.deleteMany({ where: { processingActivity: { organizationId: org.id } } });
  await db.dataProtectionImpactAssessment.deleteMany({ where: { processingActivity: { organizationId: org.id } } });
  await db.processingActivity.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("DataProtectionImpactAssessment — intégration Prisma", () => {
  it("impose l'unicité d'une AIPD par traitement", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Vidéosurveillance", requiresAipd: true },
    });

    await db.dataProtectionImpactAssessment.create({ data: { processingActivityId: activity.id } });

    await expect(
      db.dataProtectionImpactAssessment.create({ data: { processingActivityId: activity.id } }),
    ).rejects.toThrow();

    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("est supprimée en cascade quand le traitement l'est (suppression autorisée en brouillon)", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "AIPD cascade", requiresAipd: true },
    });
    const aipd = await db.dataProtectionImpactAssessment.create({ data: { processingActivityId: activity.id } });

    await db.processingActivity.delete({ where: { id: activity.id } });

    const stillExists = await db.dataProtectionImpactAssessment.findUnique({ where: { id: aipd.id } });
    expect(stillExists).toBeNull();
  });

  it("canActivateWithAipd reflète correctement l'état réellement persisté", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Biométrie", requiresAipd: true },
    });
    const aipd = await db.dataProtectionImpactAssessment.create({ data: { processingActivityId: activity.id } });

    expect(canActivateWithAipd(activity.requiresAipd, aipd).allowed).toBe(false);

    const validated = await db.dataProtectionImpactAssessment.update({
      where: { id: aipd.id },
      data: { status: "VALIDATED", validatedAt: new Date() },
    });
    expect(canActivateWithAipd(activity.requiresAipd, validated).allowed).toBe(true);

    await db.processingActivity.delete({ where: { id: activity.id } });
  });
});

describe("ConsentVersion / ConsentRecord — intégration Prisma", () => {
  it("supersède la version précédente en transaction lors d'une nouvelle publication", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Newsletter interne" },
    });

    const v1 = await db.consentVersion.create({
      data: { processingActivityId: activity.id, version: 1, title: "Notice v1", content: "Texte v1" },
    });
    expect(v1.supersededAt).toBeNull();

    const existing = await db.consentVersion.findMany({ where: { processingActivityId: activity.id } });
    const v2 = await db.$transaction(async (tx) => {
      await tx.consentVersion.update({ where: { id: v1.id }, data: { supersededAt: new Date() } });
      return tx.consentVersion.create({
        data: {
          processingActivityId: activity.id,
          version: nextConsentVersionNumber(existing),
          title: "Notice v2",
          content: "Texte v2",
        },
      });
    });

    const refreshedV1 = await db.consentVersion.findUniqueOrThrow({ where: { id: v1.id } });
    expect(refreshedV1.supersededAt).not.toBeNull();
    expect(v2.version).toBe(2);
    expect(v2.supersededAt).toBeNull();

    await db.consentVersion.deleteMany({ where: { processingActivityId: activity.id } });
    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("empêche un double consentement à la même version (contrainte d'unicité)", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Géolocalisation" },
    });
    const version = await db.consentVersion.create({
      data: { processingActivityId: activity.id, version: 1, title: "Notice", content: "Texte" },
    });

    await db.consentRecord.create({ data: { consentVersionId: version.id, userId: user.id } });
    await expect(
      db.consentRecord.create({ data: { consentVersionId: version.id, userId: user.id } }),
    ).rejects.toThrow();

    await db.consentRecord.deleteMany({ where: { consentVersionId: version.id } });
    await db.consentVersion.delete({ where: { id: version.id } });
    await db.processingActivity.delete({ where: { id: activity.id } });
  });

  it("refuse la suppression de l'utilisateur tant qu'un consentement lui est rattaché (clé étrangère RESTRICT)", async () => {
    const activity = await db.processingActivity.create({
      data: { organizationId: org.id, name: "Traitement avec consentement" },
    });
    const version = await db.consentVersion.create({
      data: { processingActivityId: activity.id, version: 1, title: "Notice", content: "Texte" },
    });
    await db.consentRecord.create({ data: { consentVersionId: version.id, userId: user.id } });

    await expect(db.user.delete({ where: { id: user.id } })).rejects.toThrow();

    await db.consentRecord.deleteMany({ where: { consentVersionId: version.id } });
    await db.consentVersion.delete({ where: { id: version.id } });
    await db.processingActivity.delete({ where: { id: activity.id } });
  });
});
