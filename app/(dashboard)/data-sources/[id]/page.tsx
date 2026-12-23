import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { canAccess } from "@/lib/rbac";
import { isDataAiReadingEnabled, isDataParcoursEnabled } from "@/lib/data-knowledge";
import type { UserRole } from "@/types";
import { DataSourceDetail } from "./DataSourceDetail";

export const metadata = { title: "Source de données" };

export default async function DataSourcePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isDataParcoursEnabled()) notFound();

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Isolation A/B (DATA-04) : sans organisation, aucun accès — jamais un
  // filtre `undefined` qui atteindrait toutes les organisations.
  if (!orgId) notFound();
  const role = (session.user as { role?: UserRole })?.role;
  const { id } = await params;

  const source = await db.dataSource.findFirst({
    where: { id, organizationId: orgId },
    include: {
      extracts: {
        include: { propositions: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!source) notFound();

  return (
    <DataSourceDetail
      source={{
        id: source.id,
        origin: source.origin,
        reference: source.reference,
        url: source.url,
        licence: source.licence,
        perimeter: source.perimeter,
        filePathname: source.filePathname,
        fileMimeType: source.fileMimeType,
        fileSize: source.fileSize,
        quarantineStatus: source.quarantineStatus,
        lastFetchedAt: source.lastFetchedAt ? source.lastFetchedAt.toISOString() : null,
        lastSuccessAt: source.lastSuccessAt ? source.lastSuccessAt.toISOString() : null,
        deletedAt: source.deletedAt ? source.deletedAt.toISOString() : null,
        extracts: source.extracts.map((ex) => ({
          id: ex.id,
          page: ex.page,
          article: ex.article,
          language: ex.language,
          unit: ex.unit,
          uncertainty: ex.uncertainty,
          rawContent: ex.rawContent,
          readable: ex.readable,
          requiresReview: ex.requiresReview,
          invalidatedAt: ex.invalidatedAt ? ex.invalidatedAt.toISOString() : null,
          origin: ex.origin,
          propositions: ex.propositions.map((p) => ({
            id: p.id,
            targetField: p.targetField,
            oldValue: p.oldValue,
            newValue: p.newValue,
            justification: p.justification,
            status: p.status,
            origin: p.origin,
          })),
        })),
      }}
      canManage={role ? canAccess(role, "data", "update") : false}
      canCreate={role ? canAccess(role, "data", "create") : false}
      canValidate={role ? canAccess(role, "data", "validate") : false}
      aiReadingEnabled={isDataAiReadingEnabled()}
    />
  );
}
