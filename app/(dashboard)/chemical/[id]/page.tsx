import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { canAccess } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { ChemicalProductDetail } from "./ChemicalProductDetail";

export const metadata = { title: "Produit chimique" };

export default async function ChemicalProductPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const { id } = await params;

  const product = await db.chemicalProduct.findFirst({
    where: { id, organizationId: orgId },
    include: {
      site: { select: { name: true } },
      safetyDataSheets: { orderBy: { version: "desc" } },
      exposureAssessments: { orderBy: { assessmentDate: "desc" }, include: { assessedBy: { select: { name: true } } } },
      substitutionReviews: { orderBy: { reviewDate: "desc" }, include: { reviewedBy: { select: { name: true } } } },
    },
  });
  if (!product) notFound();

  return (
    <ChemicalProductDetail
      product={{
        id: product.id,
        name: product.name,
        casNumber: product.casNumber,
        supplier: product.supplier,
        physicalState: product.physicalState,
        hazardStatements: product.hazardStatements,
        quantity: product.quantity,
        quantityUnit: product.quantityUnit,
        storageLocation: product.storageLocation,
        status: product.status,
        siteName: product.site?.name ?? null,
        safetyDataSheets: product.safetyDataSheets.map((s) => ({
          id: s.id,
          version: s.version,
          fileUrl: s.fileUrl,
          issueDate: s.issueDate ? s.issueDate.toISOString() : null,
          language: s.language,
          publishedAt: s.publishedAt.toISOString(),
          supersededAt: s.supersededAt ? s.supersededAt.toISOString() : null,
        })),
        exposureAssessments: product.exposureAssessments.map((a) => ({
          id: a.id,
          assessmentDate: a.assessmentDate.toISOString(),
          exposureRoute: a.exposureRoute,
          exposedWorkersCount: a.exposedWorkersCount,
          controlMeasures: a.controlMeasures,
          riskLevel: a.riskLevel,
          notes: a.notes,
          assessedByName: a.assessedBy?.name ?? null,
        })),
        substitutionReviews: product.substitutionReviews.map((r) => ({
          id: r.id,
          reviewDate: r.reviewDate.toISOString(),
          alternativesConsidered: r.alternativesConsidered,
          conclusion: r.conclusion,
          substituteProduct: r.substituteProduct,
          justification: r.justification,
          reviewedByName: r.reviewedBy?.name ?? null,
        })),
      }}
      canManage={role ? canAccess(role, "chemical", "update") : false}
      canValidate={role ? canAccess(role, "chemical", "validate") : false}
    />
  );
}
