import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { canMarkProductSubstituted } from "@/lib/chemical";
import { nextSafetyDataSheetVersion } from "@/lib/chemical";

// PRE-F12 Chemical — risques chimiques et FDS. Les règles pures sont
// couvertes par tests/unit/chemical.test.ts ; ce fichier vérifie leur
// intégration avec de vraies données Prisma (versionnement de FDS,
// cascade de suppression, contrainte d'unicité).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let user: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Chemical Org ${suffix}`, slug: `chemical-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `chemical-${suffix}@preuvia.test`, name: "Responsable Test", organizationId: org.id, role: "SITE_MANAGER" },
  });
});

afterAll(async () => {
  await db.safetyDataSheet.deleteMany({ where: { chemicalProduct: { organizationId: org.id } } });
  await db.exposureAssessment.deleteMany({ where: { chemicalProduct: { organizationId: org.id } } });
  await db.substitutionReview.deleteMany({ where: { chemicalProduct: { organizationId: org.id } } });
  await db.chemicalProduct.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("SafetyDataSheet — intégration Prisma", () => {
  it("supersède la fiche précédente en transaction lors d'un nouveau dépôt", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Acide chlorhydrique" } });

    const v1 = await db.safetyDataSheet.create({
      data: { chemicalProductId: product.id, version: 1, fileUrl: "https://example.test/fds-v1.pdf" },
    });
    expect(v1.supersededAt).toBeNull();

    const existing = await db.safetyDataSheet.findMany({ where: { chemicalProductId: product.id } });
    const v2 = await db.$transaction(async (tx) => {
      await tx.safetyDataSheet.update({ where: { id: v1.id }, data: { supersededAt: new Date() } });
      return tx.safetyDataSheet.create({
        data: {
          chemicalProductId: product.id,
          version: nextSafetyDataSheetVersion(existing),
          fileUrl: "https://example.test/fds-v2.pdf",
        },
      });
    });

    const refreshedV1 = await db.safetyDataSheet.findUniqueOrThrow({ where: { id: v1.id } });
    expect(refreshedV1.supersededAt).not.toBeNull();
    expect(v2.version).toBe(2);
    expect(v2.supersededAt).toBeNull();

    await db.chemicalProduct.delete({ where: { id: product.id } });
  });

  it("impose l'unicité d'une version de FDS par produit", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Soude caustique" } });
    await db.safetyDataSheet.create({ data: { chemicalProductId: product.id, version: 1, fileUrl: "https://example.test/a.pdf" } });

    await expect(
      db.safetyDataSheet.create({ data: { chemicalProductId: product.id, version: 1, fileUrl: "https://example.test/b.pdf" } }),
    ).rejects.toThrow();

    await db.chemicalProduct.delete({ where: { id: product.id } });
  });

  it("est supprimée en cascade quand le produit chimique l'est", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Produit jetable" } });
    const sheet = await db.safetyDataSheet.create({
      data: { chemicalProductId: product.id, version: 1, fileUrl: "https://example.test/c.pdf" },
    });

    await db.chemicalProduct.delete({ where: { id: product.id } });

    const stillExists = await db.safetyDataSheet.findUnique({ where: { id: sheet.id } });
    expect(stillExists).toBeNull();
  });
});

describe("SubstitutionReview — intégration Prisma et canMarkProductSubstituted", () => {
  it("reflète correctement l'état réellement persisté avant et après conclusion", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Toluène" } });

    const planned = await db.substitutionReview.create({
      data: { chemicalProductId: product.id, conclusion: "PLANNED", reviewedById: user.id },
    });
    let reviews = await db.substitutionReview.findMany({ where: { chemicalProductId: product.id } });
    expect(canMarkProductSubstituted("SUBSTITUTED", reviews).allowed).toBe(false);

    await db.substitutionReview.update({ where: { id: planned.id }, data: { conclusion: "SUBSTITUTED" } });
    reviews = await db.substitutionReview.findMany({ where: { chemicalProductId: product.id } });
    expect(canMarkProductSubstituted("SUBSTITUTED", reviews).allowed).toBe(true);

    const updated = await db.chemicalProduct.update({ where: { id: product.id }, data: { status: "SUBSTITUTED" } });
    expect(updated.status).toBe("SUBSTITUTED");

    await db.chemicalProduct.delete({ where: { id: product.id } });
  });

  it("est supprimée en cascade quand le produit chimique l'est", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Produit jetable 2" } });
    const review = await db.substitutionReview.create({ data: { chemicalProductId: product.id } });

    await db.chemicalProduct.delete({ where: { id: product.id } });

    const stillExists = await db.substitutionReview.findUnique({ where: { id: review.id } });
    expect(stillExists).toBeNull();
  });
});

describe("ExposureAssessment — intégration Prisma", () => {
  it("se crée rattachée à un évaluateur et est supprimée en cascade avec le produit", async () => {
    const product = await db.chemicalProduct.create({ data: { organizationId: org.id, name: "Produit jetable 3" } });
    const assessment = await db.exposureAssessment.create({
      data: { chemicalProductId: product.id, assessedById: user.id, riskLevel: "HIGH" },
    });
    expect(assessment.assessedById).toBe(user.id);

    await db.chemicalProduct.delete({ where: { id: product.id } });

    const stillExists = await db.exposureAssessment.findUnique({ where: { id: assessment.id } });
    expect(stillExists).toBeNull();
  });
});

describe("ChemicalProduct — intégration Prisma", () => {
  it("refuse la suppression de l'organisation tant qu'un produit lui est rattaché", async () => {
    const localOrg = await db.organization.create({ data: { name: `Chemical Org B ${suffix}`, slug: `chemical-org-b-${suffix}` } });
    const product = await db.chemicalProduct.create({ data: { organizationId: localOrg.id, name: "Bloquant" } });

    await expect(db.organization.delete({ where: { id: localOrg.id } })).rejects.toThrow();

    await db.chemicalProduct.delete({ where: { id: product.id } });
    await db.organization.delete({ where: { id: localOrg.id } });
  });
});
