import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { canBulkReview, effectiveRiskLevel, validateMeasureUpdate } from "@/lib/risk-measures";
import {
  applyMeasureUpdate,
  bulkMeasureSchema,
  measureErrorResponse,
  measureInclude,
  requireRiskActor,
} from "@/lib/risk-measures-service";

interface Excluded {
  id: string;
  description: string | null;
  reason: string;
}

/**
 * Traitement groupé. `dryRun: true` renvoie ce qui changerait sans rien
 * écrire. En exécution, un lot contenant une mesure refusée est rejeté en bloc
 * (400, liste `excluded`) : l'appelant renvoie les seuls identifiants
 * `eligible`, qui sont alors traités normalement. Jamais d'écriture partielle
 * derrière un code d'erreur.
 */
export async function POST(req: NextRequest) {
  const actor = await requireRiskActor("update");
  if (actor instanceof NextResponse) return actor;

  const parsed = bulkMeasureSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }
  const { ids: rawIds, dryRun, ...input } = parsed.data;
  const ids = [...new Set(rawIds)];

  if (input.reviewStatus === "TODO") {
    const forbidden = requirePermission(actor.role, "action_plans", "create");
    if (forbidden) return forbidden;
  }

  try {
    return await db.$transaction(
      async (tx) => {
        const measures = await tx.riskMeasure.findMany({
          where: { id: { in: ids }, organizationId: actor.orgId },
          include: measureInclude,
        });
        const byId = new Map(measures.map((m) => [m.id, m]));

        const excluded: Excluded[] = [];
        const unchanged: string[] = [];
        const eligible: typeof measures = [];
        for (const id of ids) {
          const measure = byId.get(id);
          if (!measure) {
            excluded.push({ id, description: null, reason: "Mesure introuvable." });
            continue;
          }
          // Déjà dans l'état visé : on n'écrase pas une décision individuelle.
          if (measure.reviewStatus === input.reviewStatus) {
            unchanged.push(id);
            continue;
          }
          const bulkCheck = canBulkReview(effectiveRiskLevel(measure.risk), input.reviewStatus);
          if (!bulkCheck.allowed) {
            excluded.push({ id, description: measure.description, reason: bulkCheck.reason ?? "Refusée." });
            continue;
          }
          // Les champs communs manquants concernent tout le lot, pas une mesure.
          const check = validateMeasureUpdate(measure.reviewStatus, input);
          if (!check.allowed) return NextResponse.json({ error: check.reason }, { status: 400 });
          eligible.push(measure);
        }

        const preview = {
          reviewStatus: input.reviewStatus,
          eligible: eligible.map((m) => ({
            id: m.id,
            description: m.description,
            riskDescription: m.risk.hazardDescription,
            from: m.reviewStatus,
            losesVerifiedEfficacy: m.efficacyVerified,
          })),
          unchanged,
          excluded,
        };

        if (dryRun) return NextResponse.json({ dryRun: true, ...preview });
        if (excluded.length > 0) {
          return NextResponse.json(
            { error: `${excluded.length} mesure(s) refusée(s) dans ce lot : aucune modification appliquée.`, ...preview },
            { status: 400 },
          );
        }

        for (const measure of eligible) {
          await applyMeasureUpdate(tx, measure, input, actor, { bulk: true });
        }
        return NextResponse.json({ dryRun: false, updated: eligible.map((m) => m.id), unchanged });
      },
      { timeout: 30_000 },
    );
  } catch (error) {
    return measureErrorResponse(error);
  }
}
