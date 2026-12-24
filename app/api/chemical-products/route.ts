import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateChemicalProductSchema = z.object({
  name: z.string().min(2).max(200),
  siteId: z.string().optional(),
  casNumber: z.string().max(50).optional(),
  supplier: z.string().max(200).optional(),
  physicalState: z.enum(["SOLID", "LIQUID", "GAS", "AEROSOL", "OTHER"]).optional(),
  hazardStatements: z.array(z.string().min(1).max(20)).max(50).optional(),
  quantity: z.number().min(0).optional(),
  quantityUnit: z.string().max(20).optional(),
  storageLocation: z.string().max(200).optional(),
});

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "view");
  if (forbidden) return forbidden;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");

  const products = await db.chemicalProduct.findMany({
    where: {
      organizationId: orgId,
      ...(status ? { status: status as "ACTIVE" | "SUBSTITUTED" | "WITHDRAWN" } : {}),
    },
    include: {
      site: { select: { name: true } },
      _count: { select: { safetyDataSheets: true, exposureAssessments: true, substitutionReviews: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(products);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "chemical", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateChemicalProductSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const userId = (session.user as { id?: string }).id;

  const product = await db.chemicalProduct.create({
    data: { ...parsed.data, organizationId: orgId, createdBy: userId },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: "CREATE_CHEMICAL_PRODUCT",
      resource: "ChemicalProduct",
      resourceId: product.id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(product, { status: 201 });
}
