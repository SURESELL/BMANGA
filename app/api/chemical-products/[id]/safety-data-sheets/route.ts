import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { nextSafetyDataSheetVersion } from "@/lib/chemical";
import type { UserRole } from "@/types";

const CreateSafetyDataSheetSchema = z.object({
  fileUrl: z.string().min(1).max(2000),
  fileSize: z.number().int().min(0).optional(),
  mimeType: z.string().max(100).optional(),
  issueDate: z.string().datetime().optional(),
  language: z.string().max(10).optional(),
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

  const sheets = await db.safetyDataSheet.findMany({
    where: { chemicalProductId: id },
    orderBy: { version: "desc" },
  });

  return NextResponse.json(sheets);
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
  const parsed = CreateSafetyDataSheetSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const userId = (session.user as { id?: string }).id;
  const existing = await db.safetyDataSheet.findMany({
    where: { chemicalProductId: id },
    select: { version: true },
  });

  const sheet = await db.$transaction(async (tx) => {
    await tx.safetyDataSheet.updateMany({
      where: { chemicalProductId: id, supersededAt: null },
      data: { supersededAt: new Date() },
    });
    return tx.safetyDataSheet.create({
      data: {
        ...parsed.data,
        chemicalProductId: id,
        version: nextSafetyDataSheetVersion(existing),
        createdBy: userId,
      },
    });
  });

  return NextResponse.json(sheet, { status: 201 });
}
