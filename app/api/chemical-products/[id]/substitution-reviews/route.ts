import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateSubstitutionReviewSchema = z.object({
  alternativesConsidered: z.string().max(2000).optional(),
  conclusion: z.enum(["NOT_POSSIBLE", "PLANNED", "SUBSTITUTED"]).optional(),
  substituteProduct: z.string().max(200).optional(),
  justification: z.string().max(2000).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "view");
  if (forbidden) return forbidden;

  const product = await db.chemicalProduct.findFirst({ where: { id, organizationId: orgId } });
  if (!product) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const reviews = await db.substitutionReview.findMany({
    where: { chemicalProductId: id },
    include: { reviewedBy: { select: { name: true } } },
    orderBy: { reviewDate: "desc" },
  });

  return NextResponse.json(reviews);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "create");
  if (forbidden) return forbidden;

  const product = await db.chemicalProduct.findFirst({ where: { id, organizationId: orgId } });
  if (!product) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = CreateSubstitutionReviewSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Conclure directement SUBSTITUTED à la création est une décision de
  // prévention engageante : réservée au même rôle que le passage du
  // produit au statut SUBSTITUTED (voir PATCH /chemical-products/[id]).
  if (parsed.data.conclusion === "SUBSTITUTED") {
    const forbiddenValidate = requirePermission((session.user as { role?: UserRole }).role, "chemical", "validate");
    if (forbiddenValidate) return forbiddenValidate;
  }

  const userId = (session.user as { id?: string }).id;

  const review = await db.substitutionReview.create({
    data: { ...parsed.data, chemicalProductId: id, reviewedById: userId },
  });

  return NextResponse.json(review, { status: 201 });
}
