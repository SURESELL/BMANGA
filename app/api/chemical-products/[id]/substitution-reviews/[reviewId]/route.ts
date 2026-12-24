import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateSubstitutionReviewSchema = z.object({
  alternativesConsidered: z.string().max(2000).optional(),
  conclusion: z.enum(["NOT_POSSIBLE", "PLANNED", "SUBSTITUTED"]).optional(),
  substituteProduct: z.string().max(200).optional(),
  justification: z.string().max(2000).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; reviewId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id, reviewId } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "update");
  if (forbidden) return forbidden;

  const review = await db.substitutionReview.findFirst({
    where: { id: reviewId, chemicalProductId: id, chemicalProduct: { organizationId: orgId } },
  });
  if (!review) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateSubstitutionReviewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Conclure à SUBSTITUTED est une décision de prévention engageante :
  // réservée au même rôle que le passage du produit au statut SUBSTITUTED.
  if (parsed.data.conclusion === "SUBSTITUTED" && review.conclusion !== "SUBSTITUTED") {
    const forbiddenValidate = requirePermission((session.user as { role?: UserRole }).role, "chemical", "validate");
    if (forbiddenValidate) return forbiddenValidate;
  }

  const updated = await db.substitutionReview.update({
    where: { id: reviewId },
    data: parsed.data,
  });

  return NextResponse.json(updated);
}
