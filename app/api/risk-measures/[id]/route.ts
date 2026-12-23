import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import {
  MeasureError,
  applyMeasureUpdate,
  deleteMeasure,
  measureErrorResponse,
  measureInclude,
  requireRiskActor,
  serializeMeasure,
  updateMeasureSchema,
} from "@/lib/risk-measures-service";

/**
 * Point d'entrée unique de la revue : changement d'état (y compris
 * l'annulation, retour à TO_REVIEW) et correction des champs de l'état courant.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("update");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  const parsed = updateMeasureSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }
  const input = parsed.data;

  // Vérifier l'efficacité débloque la baisse du risque : décision de
  // validation (responsable de site au minimum), pas une simple saisie.
  if (input.efficacyVerified) {
    const forbidden = requirePermission(actor.role, "risks", "validate");
    if (forbidden) return forbidden;
  }
  if (input.actionPlan || input.reviewStatus === "TODO") {
    const forbidden = requirePermission(actor.role, "action_plans", "create");
    if (forbidden) return forbidden;
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const measure = await tx.riskMeasure.findFirst({
        where: { id, organizationId: actor.orgId },
        include: measureInclude,
      });
      if (!measure) throw new MeasureError("Introuvable", 404);
      return applyMeasureUpdate(tx, measure, input, actor);
    });
    return NextResponse.json({
      ...serializeMeasure(result.measure),
      residualRiskReset: result.residualRiskReset,
    });
  } catch (error) {
    return measureErrorResponse(error);
  }
}

/**
 * Suppression définitive, sans soft-delete : l'état complet de la mesure est
 * consigné dans AuditLog avant disparition, ce qui suffit à la traçabilité.
 * Le plan d'action éventuellement rattaché est conservé.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("delete");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  try {
    const result = await db.$transaction(async (tx) => {
      const measure = await tx.riskMeasure.findFirst({
        where: { id, organizationId: actor.orgId },
        include: measureInclude,
      });
      if (!measure) throw new MeasureError("Introuvable", 404);
      return deleteMeasure(tx, measure, actor);
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return measureErrorResponse(error);
  }
}
