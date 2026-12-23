import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataParcoursDisabledResponse, isDataParcoursEnabled, recordFetchAttempt } from "@/lib/data-knowledge";

/**
 * P0 : aucun fournisseur de veille externe n'est qualifié ni autorisé
 * (parcours.md §DATA, lot P2). Toute tentative de rafraîchissement d'une
 * source EXTERNAL/WEB est donc simulée indisponible — jamais un succès
 * fictif — tout en préservant la date de la dernière capture réelle
 * (DATA-05 : « Date du cache visible »).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "update");
  if (forbidden) return forbidden;

  const { id } = await params;

  const source = await db.dataSource.findFirst({ where: { id, organizationId: orgId } });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (source.deletedAt) return NextResponse.json({ error: "Source invalidée : aucun rafraîchissement possible." }, { status: 409 });
  if (source.origin === "INTERNAL") {
    return NextResponse.json({ error: "Une source interne ne se rafraîchit pas : déposez une nouvelle version." }, { status: 400 });
  }

  const attempt = recordFetchAttempt(source, false);

  const updated = await db.dataSource.update({
    where: { id },
    data: { lastFetchedAt: attempt.lastFetchedAt, lastSuccessAt: attempt.lastSuccessAt },
  });

  return NextResponse.json({
    ...updated,
    stale: attempt.stale,
    message: "Aucun fournisseur de veille qualifié n'est activé (P0 : adaptateur simulé). Dernière capture réelle affichée ci-dessus.",
  });
}
