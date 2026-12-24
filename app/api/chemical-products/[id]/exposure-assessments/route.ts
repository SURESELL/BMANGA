import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateExposureAssessmentSchema = z.object({
  exposureRoute: z.enum(["INHALATION", "SKIN_CONTACT", "INGESTION", "EYE_CONTACT", "OTHER"]).optional(),
  exposedWorkersCount: z.number().int().min(0).optional(),
  controlMeasures: z.string().max(2000).optional(),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  notes: z.string().max(2000).optional(),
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

  const assessments = await db.exposureAssessment.findMany({
    where: { chemicalProductId: id },
    include: { assessedBy: { select: { name: true } } },
    orderBy: { assessmentDate: "desc" },
  });

  return NextResponse.json(assessments);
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
  const parsed = CreateExposureAssessmentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const userId = (session.user as { id?: string }).id;

  const assessment = await db.exposureAssessment.create({
    data: { ...parsed.data, chemicalProductId: id, assessedById: userId },
  });

  return NextResponse.json(assessment, { status: 201 });
}
