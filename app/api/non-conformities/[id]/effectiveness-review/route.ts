import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canSubmitEffectivenessReview, NC_DETAIL_INCLUDE } from "@/lib/capa";
import type { UserRole } from "@/types";

const ReviewSchema = z.object({
  verdict: z.enum(["EFFECTIVE", "NOT_EFFECTIVE"]),
  notes: z.string().optional(),
});

/**
 * Revue d'efficacité CAPA (PRE-F02 du CDC PREUVIA 360) : décision réservée
 * au rôle "validate" (ORG_ADMIN+), distincte du rôle "update" (AUDITOR) qui
 * gère les actions CAPA au quotidien — même logique de séparation que les
 * autres décisions de ce niveau dans l'application (programmes d'audit,
 * permis de travail).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "non_conformities", "validate");
  if (forbidden) return forbidden;

  const nc = await db.nonConformity.findFirst({
    where: { id, organizationId: orgId },
    include: { capaActions: true },
  });
  if (!nc) return NextResponse.json({ error: "Non-conformité introuvable." }, { status: 404 });
  if (nc.status === "DONE" || nc.status === "CANCELED") {
    return NextResponse.json({ error: "Cette non-conformité est déjà clôturée." }, { status: 409 });
  }

  const guard = canSubmitEffectivenessReview(nc.capaActions);
  if (!guard.allowed) return NextResponse.json({ error: guard.reason }, { status: 409 });

  const body = await req.json().catch(() => null);
  const parsed = ReviewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const updated = await db.nonConformity.update({
    where: { id },
    data: {
      effectivenessVerdict: parsed.data.verdict,
      effectivenessNotes: parsed.data.notes,
      effectivenessReviewedAt: new Date(),
      effectivenessReviewedBy: session.user.id,
    },
    include: NC_DETAIL_INCLUDE,
  });

  return NextResponse.json(updated);
}
