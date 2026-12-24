import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { calculateRiskScore, getRiskLevel } from "@/lib/utils";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

// Le formulaire envoie "" quand aucune option n'est sélectionnée (voir
// app/(dashboard)/risks/new/page.tsx) : une chaîne vide n'est pas un id de
// relation valide pour Prisma (violerait la contrainte de clé étrangère),
// donc on la traite comme absente plutôt que comme une valeur fournie.
const optionalId = z.string().optional().transform((v) => (v && v.trim() ? v : undefined));

const createRiskSchema = z.object({
  workUnitId:           optionalId,
  siteId:               optionalId,
  hazardId:             optionalId,
  hazardDescription:    z.string().min(5).max(500),
  situationDangereux:   z.string().optional(),
  exposedPersons:       z.string().optional(),
  existingMeasures:     z.string().optional(),
  grossFrequency:       z.number().int().min(1).max(5),
  grossGravity:         z.number().int().min(1).max(5),
  grossMastery:         z.number().int().min(1).max(3),
  notes:                z.string().optional(),
});

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const { searchParams } = new URL(req.url);
  const level = searchParams.get("level");
  const siteId = searchParams.get("siteId");

  const risks = await db.risk.findMany({
    where: {
      organizationId: orgId,
      ...(level && { riskLevel: level as never }),
      ...(siteId && { siteId }),
    },
    include: {
      workUnit:   { select: { name: true } },
      hazard:     { select: { name: true, family: true } },
      actionPlans: { select: { id: true, status: true } },
    },
    orderBy: [{ riskLevel: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(risks);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "risks", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = createRiskSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { grossFrequency, grossGravity, grossMastery, ...rest } = parsed.data;
  const grossRisk = calculateRiskScore(grossFrequency, grossGravity, grossMastery);
  const riskLevel = getRiskLevel(grossRisk);

  // Rattache le risque au DUERP courant de l'organisation (le plus récent
  // non encore validé — un DUERP validé est immuable, voir
  // app/api/duerp/[id]/route.ts). Sans ce rattachement, aucun code de ce
  // dépôt ne reliait jamais un risque créé via ce formulaire à un DUERP, et
  // l'export PDF du DUERP (app/api/duerp/[id]/export/pdf/route.ts) affichait
  // alors toujours zéro risque — bug pré-existant trouvé en vérifiant le
  // contrat de l'export du CDC V2.2, corrigé ici.
  const currentDuerp = await db.dUERP.findFirst({
    where: { organizationId: orgId, validatedAt: null },
    orderBy: [{ year: "desc" }, { version: "desc" }],
    select: { id: true },
  });

  const risk = await db.risk.create({
    data: {
      organizationId: orgId,
      grossFrequency,
      grossGravity,
      grossMastery,
      grossRisk,
      residualFrequency: grossFrequency,
      residualGravity: grossGravity,
      residualMastery: grossMastery,
      residualRisk: grossRisk,
      riskLevel,
      ...rest,
      // Le texte libre du formulaire alimente aussi une mesure structurée
      // "À examiner" : sans cela, les mesures saisies à la création d'un
      // risque échapperaient à la revue (existingMeasures est historique).
      ...(rest.existingMeasures?.trim()
        ? { measures: { create: { organizationId: orgId, description: rest.existingMeasures.trim() } } }
        : {}),
      ...(currentDuerp ? { duerps: { connect: { id: currentDuerp.id } } } : {}),
    },
  });

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      userId: session.user.id,
      action: "CREATE_RISK",
      resource: "risk",
      resourceId: risk.id,
    },
  });

  return NextResponse.json(risk, { status: 201 });
}
