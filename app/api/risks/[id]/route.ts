import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { calculateRiskScore, getRiskLevel } from "@/lib/utils";
import { EFFICACY_REQUIRED_MESSAGE, canLowerResidualRisk, hasVerifiedEfficacy, riskLevelRank } from "@/lib/risk-measures";
import type { UserRole } from "@/types";

const UpdateSchema = z.object({
  hazardDescription: z.string().min(2).optional(),
  situationDangereux: z.string().optional(),
  exposedPersons: z.string().optional(),
  existingMeasures: z.string().optional(),
  grossFrequency: z.number().int().min(1).max(5).optional(),
  grossGravity: z.number().int().min(1).max(5).optional(),
  grossMastery: z.number().int().min(1).max(3).optional(),
  residualFrequency: z.number().int().min(1).max(5).optional(),
  residualGravity: z.number().int().min(1).max(5).optional(),
  residualMastery: z.number().int().min(1).max(3).optional(),
  riskLevel: z.enum(["NEGLIGIBLE", "LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  notes: z.string().optional(),
  siteId: z.string().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans organisation (consultant, super
  // admin), la requête porterait sur les risques de toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const risk = await db.risk.findFirst({
    where: { id, organizationId: orgId },
    include: {
      site: { select: { name: true } },
      actionPlans: { select: { id: true } },
    },
  });

  if (!risk) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  return NextResponse.json({
    ...risk,
    _count: { actionPlans: risk.actionPlans.length },
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans organisation (consultant, super
  // admin), la requête porterait sur les risques de toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "risks", "update");
  if (forbidden) return forbidden;

  const risk = await db.risk.findFirst({
    where: { id, organizationId: orgId },
    include: { measures: { select: { reviewStatus: true, efficacyVerified: true } } },
  });
  if (!risk) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const data = parsed.data;

  const grossFrequency = data.grossFrequency ?? risk.grossFrequency;
  const grossGravity = data.grossGravity ?? risk.grossGravity;
  const grossMastery = data.grossMastery ?? risk.grossMastery;
  const shouldRecalcGross = data.grossFrequency !== undefined || data.grossGravity !== undefined || data.grossMastery !== undefined;
  const residualRequested = data.residualFrequency !== undefined || data.residualGravity !== undefined || data.residualMastery !== undefined;

  let residualFrequency = data.residualFrequency ?? risk.residualFrequency;
  let residualGravity = data.residualGravity ?? risk.residualGravity;
  let residualMastery = data.residualMastery ?? risk.residualMastery;
  let shouldRecalcResidual = residualRequested;

  // "Seule une efficacité vérifiée autorise la baisse du risque selon le
  // barème" (cahier des charges §4) — voir lib/risk-measures.ts.
  if (shouldRecalcGross || residualRequested) {
    const check = canLowerResidualRisk(
      { grossFrequency, grossGravity, grossMastery, residualFrequency, residualGravity, residualMastery },
      risk.measures,
    );
    if (!check.allowed) {
      if (residualRequested) return NextResponse.json({ error: check.reason }, { status: 400 });
      // Seule la cotation brute est réévaluée à la hausse : la résiduelle la
      // suit, sinon elle paraîtrait abaissée sans efficacité vérifiée.
      residualFrequency = grossFrequency;
      residualGravity = grossGravity;
      residualMastery = grossMastery;
      shouldRecalcResidual = true;
    }
  }
  // Même règle pour le niveau, modifiable directement par cette route.
  const grossLevel = getRiskLevel(calculateRiskScore(grossFrequency, grossGravity, grossMastery));
  if (
    data.riskLevel &&
    riskLevelRank(data.riskLevel) < riskLevelRank(grossLevel) &&
    !hasVerifiedEfficacy(risk.measures)
  ) {
    return NextResponse.json({ error: EFFICACY_REQUIRED_MESSAGE }, { status: 400 });
  }

  const updated = await db.risk.update({
    where: { id },
    data: {
      ...data,
      ...(shouldRecalcGross ? { grossRisk: calculateRiskScore(grossFrequency, grossGravity, grossMastery) } : {}),
      ...(shouldRecalcResidual
        ? {
            residualFrequency,
            residualGravity,
            residualMastery,
            residualRisk: calculateRiskScore(residualFrequency, residualGravity, residualMastery),
          }
        : {}),
    },
    include: {
      site: { select: { name: true } },
    },
  });

  return NextResponse.json(updated);
}
