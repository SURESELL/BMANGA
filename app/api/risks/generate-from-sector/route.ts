import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { calculateRiskScore, getRiskLevel } from "@/lib/utils";
import { findSectorTemplate } from "@/lib/duerp/sector-templates";
import type { UserRole } from "@/types";

// Génération de brouillons DUERP par secteur (plan P1 du prompt PREUVIA 360).
// Crée des Risk/RiskMeasure réels (origin: SECTOR_TEMPLATE) : ce sont des
// propositions à ajuster, pas un nouvel état bloquant — le même cycle de vie
// que tout risque saisi à la main s'applique ensuite (voir
// lib/duerp/sector-templates.ts).
export async function POST(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "risks", "create");
  if (forbidden) return forbidden;

  const userId = session.user.id!;

  const organization = await db.organization.findUnique({ where: { id: orgId }, select: { sector: true } });
  const template = findSectorTemplate(organization?.sector);
  if (!template) {
    return NextResponse.json(
      { error: "Aucun modèle de risques standards n'est disponible pour ce secteur." },
      { status: 404 }
    );
  }

  // Idempotence : un reclic ne doit pas dupliquer les risques déjà générés
  // pour ce modèle (même si l'utilisateur en a depuis modifié le contenu).
  const alreadyGenerated = await db.risk.findFirst({
    where: { organizationId: orgId, templateKey: template.key },
    select: { id: true },
  });
  if (alreadyGenerated) {
    return NextResponse.json(
      { error: "Les risques standards de ce secteur ont déjà été générés pour votre organisation." },
      { status: 409 }
    );
  }

  const hazards = await db.hazard.findMany({
    where: { code: { in: template.risks.map((r) => r.hazardCode) } },
    select: { id: true, code: true },
  });
  const hazardIdByCode = new Map(hazards.map((h) => [h.code, h.id]));

  // Rattache les risques générés au DUERP courant de l'organisation, comme
  // POST /api/risks (un DUERP validé est immuable).
  const currentDuerp = await db.dUERP.findFirst({
    where: { organizationId: orgId, validatedAt: null },
    orderBy: [{ year: "desc" }, { version: "desc" }],
    select: { id: true },
  });

  const created = await db.$transaction(async (tx) => {
    const risks = [];
    for (const riskTemplate of template.risks) {
      const score = calculateRiskScore(riskTemplate.grossFrequency, riskTemplate.grossGravity, riskTemplate.grossMastery);
      const risk = await tx.risk.create({
        data: {
          organizationId: orgId,
          hazardId: hazardIdByCode.get(riskTemplate.hazardCode),
          hazardDescription: riskTemplate.hazardDescription,
          situationDangereux: riskTemplate.situationDangereux,
          grossFrequency: riskTemplate.grossFrequency,
          grossGravity: riskTemplate.grossGravity,
          grossMastery: riskTemplate.grossMastery,
          grossRisk: score,
          residualFrequency: riskTemplate.grossFrequency,
          residualGravity: riskTemplate.grossGravity,
          residualMastery: riskTemplate.grossMastery,
          residualRisk: score,
          riskLevel: getRiskLevel(score),
          origin: "SECTOR_TEMPLATE",
          templateKey: template.key,
          measures: {
            create: riskTemplate.measures.map((description) => ({ organizationId: orgId, description })),
          },
          ...(currentDuerp ? { duerps: { connect: { id: currentDuerp.id } } } : {}),
        },
      });
      risks.push(risk);
    }

    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "GENERATE_RISKS_FROM_SECTOR",
        resource: "risk",
        resourceId: template.key,
        details: { sectorLabel: template.sectorLabel, count: risks.length },
      },
    });

    return risks;
  });

  return NextResponse.json({ count: created.length, risks: created }, { status: 201 });
}
