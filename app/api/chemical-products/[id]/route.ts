import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canMarkProductSubstituted, canTransitionChemicalProductStatus } from "@/lib/chemical";
import type { UserRole } from "@/types";

const UpdateChemicalProductSchema = z.object({
  name: z.string().min(2).max(200).optional(),
  siteId: z.string().nullable().optional(),
  casNumber: z.string().max(50).optional(),
  supplier: z.string().max(200).optional(),
  physicalState: z.enum(["SOLID", "LIQUID", "GAS", "AEROSOL", "OTHER"]).optional(),
  hazardStatements: z.array(z.string().min(1).max(20)).max(50).optional(),
  quantity: z.number().min(0).optional(),
  quantityUnit: z.string().max(20).optional(),
  storageLocation: z.string().max(200).optional(),
  status: z.enum(["ACTIVE", "SUBSTITUTED", "WITHDRAWN"]).optional(),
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

  const product = await db.chemicalProduct.findFirst({
    where: { id, organizationId: orgId },
    include: {
      site: { select: { name: true } },
      safetyDataSheets: { orderBy: { version: "desc" } },
      exposureAssessments: { orderBy: { assessmentDate: "desc" }, include: { assessedBy: { select: { name: true } } } },
      substitutionReviews: { orderBy: { reviewDate: "desc" }, include: { reviewedBy: { select: { name: true } } } },
    },
  });
  if (!product) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(product);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "update");
  if (forbidden) return forbidden;

  const product = await db.chemicalProduct.findFirst({
    where: { id, organizationId: orgId },
    include: { substitutionReviews: { select: { conclusion: true } } },
  });
  if (!product) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateChemicalProductSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { status: nextStatus, ...rest } = parsed.data;

  if (nextStatus && nextStatus !== product.status) {
    const transitionCheck = canTransitionChemicalProductStatus(product.status, nextStatus);
    if (!transitionCheck.allowed) {
      return NextResponse.json({ error: transitionCheck.reason }, { status: 409 });
    }
    if (nextStatus === "SUBSTITUTED") {
      const substitutionCheck = canMarkProductSubstituted(nextStatus, product.substitutionReviews);
      if (!substitutionCheck.allowed) {
        return NextResponse.json({ error: substitutionCheck.reason }, { status: 409 });
      }
      const forbiddenValidate = requirePermission((session.user as { role?: UserRole }).role, "chemical", "validate");
      if (forbiddenValidate) return forbiddenValidate;
    }
  }

  const updated = await db.chemicalProduct.update({
    where: { id },
    data: {
      ...rest,
      ...(nextStatus && nextStatus !== product.status ? { status: nextStatus } : {}),
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "delete");
  if (forbidden) return forbidden;

  const product = await db.chemicalProduct.findFirst({ where: { id, organizationId: orgId } });
  if (!product) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.chemicalProduct.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
