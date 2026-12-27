import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { requirePermission, type Action } from "@/lib/rbac";
import {
  MEASURE_REVIEW_STATUSES,
  effectiveRiskLevel,
  hasVerifiedEfficacy,
  isAssignmentMissing,
  isNaReviewDue,
  isResidualLowered,
  suggestPriority,
  validateMeasureUpdate,
} from "@/lib/risk-measures";
import type { UserRole } from "@/types";

// Accès base de la revue des mesures, partagé par la route unitaire et le
// traitement groupé pour qu'une même transition suive toujours les mêmes règles.

export interface Actor {
  userId: string;
  orgId: string;
  role: UserRole;
}

/** Erreur métier traduite telle quelle en réponse HTTP par la route. */
export class MeasureError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

/** Session + organisation + permission `risks`, ou la réponse d'erreur. */
export async function requireRiskActor(action: Action): Promise<Actor | NextResponse> {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const { organizationId, role } = session.user as { organizationId?: string; role?: UserRole };
  // Organisation exigée explicitement : `organizationId: undefined` dans un
  // filtre Prisma reviendrait à ne pas filtrer du tout.
  if (!organizationId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const forbidden = requirePermission(role, "risks", action);
  if (forbidden) return forbidden;
  return { userId: session.user.id, orgId: organizationId, role: role as UserRole };
}

export function measureErrorResponse(error: unknown): NextResponse {
  if (error instanceof MeasureError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  // Plan d'action déjà rattaché à une autre mesure par une requête simultanée.
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return NextResponse.json({ error: "Ce plan d'action est déjà rattaché à une autre mesure." }, { status: 409 });
  }
  throw error;
}

// ── Schémas d'entrée ─────────────────────────────────────────────────────

/** Accepte "AAAA-MM-JJ" (champ date) comme une date ISO complète. */
const dateInput = z
  .string()
  .refine((v) => /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v)), "Date invalide")
  .transform((v) => new Date(v));

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullable()
    .transform((v) => v?.trim() || null);

const actionPlanFields = {
  title: z.string().trim().min(2).max(200).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  priorityReason: optionalText(1000).optional(),
  ownerId: optionalText(100).optional(),
  dueDate: dateInput.nullable().optional(),
  dueDateType: z.enum(["RECOMMENDED", "MANDATORY"]).optional(),
  budget: z.number().min(0).nullable().optional(),
  resources: optionalText(2000).optional(),
  successCriteria: optionalText(2000).optional(),
};

export const createMeasureSchema = z.object({ description: z.string().trim().min(2).max(2000) }).strict();

export const updateMeasureSchema = z
  .object({
    description: z.string().trim().min(2).max(2000).optional(),
    comment: optionalText(5000).optional(),
    hazardPresent: z.boolean().nullable().optional(),
    reviewStatus: z.enum(MEASURE_REVIEW_STATUSES).optional(),
    completedAt: dateInput.optional(),
    completionJustification: z.string().trim().max(5000).optional(),
    verificationRequired: z.boolean().optional(),
    efficacyVerified: z.boolean().optional(),
    naJustification: z.string().trim().max(5000).optional(),
    naReviewDate: dateInput.optional(),
    // `id` : rattacher un plan existant plutôt que d'en créer un.
    actionPlan: z.object({ id: z.string().min(1).optional(), ...actionPlanFields }).strict().optional(),
  })
  .strict();

export type UpdateMeasureInput = z.infer<typeof updateMeasureSchema>;

// `efficacyVerified` est volontairement absent (et rejeté par .strict()) :
// une efficacité se vérifie mesure par mesure, jamais en lot.
export const bulkMeasureSchema = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(200),
    dryRun: z.boolean().default(false),
    reviewStatus: z.enum(MEASURE_REVIEW_STATUSES),
    completedAt: dateInput.optional(),
    completionJustification: z.string().trim().max(5000).optional(),
    verificationRequired: z.boolean().optional(),
    naJustification: z.string().trim().max(5000).optional(),
    naReviewDate: dateInput.optional(),
    actionPlan: z.object(actionPlanFields).strict().optional(),
  })
  .strict();

// ── Lecture ──────────────────────────────────────────────────────────────

const userName = { select: { id: true, name: true } } as const;

export const measureInclude = {
  completedByUser: userName,
  efficacyVerifiedByUser: userName,
  naDecidedByUser: userName,
  actionPlan: { include: { owner: userName } },
  evidences: { select: { id: true, title: true, fileUrl: true, type: true }, orderBy: { createdAt: "asc" } },
  risk: {
    select: { id: true, hazardDescription: true, riskLevel: true, grossRisk: true, workUnit: { select: { name: true } } },
  },
} satisfies Prisma.RiskMeasureInclude;

export type MeasureWithRelations = Prisma.RiskMeasureGetPayload<{ include: typeof measureInclude }>;

/** `missingAssignment` : signalement "affectation manquante" prêt à afficher. */
export function serializeMeasure(measure: MeasureWithRelations) {
  return { ...measure, missingAssignment: isAssignmentMissing(measure), naReviewDue: isNaReviewDue(measure) };
}

// ── Écriture ─────────────────────────────────────────────────────────────

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** État complet consigné au journal : permet de retrouver une décision annulée. */
function snapshot(m: MeasureWithRelations) {
  const { risk: _risk, completedByUser: _c, efficacyVerifiedByUser: _e, naDecidedByUser: _n, actionPlan, ...fields } = m;
  if (!actionPlan) return { ...fields, actionPlan: null };
  const { owner: _owner, ...plan } = actionPlan;
  return { ...fields, actionPlan: plan };
}

const CLEARED_DECISION = {
  completedAt: null,
  completedByUserId: null,
  completionJustification: null,
  verificationRequired: false,
  efficacyVerified: false,
  efficacyVerifiedAt: null,
  efficacyVerifiedByUserId: null,
  naJustification: null,
  naReviewDate: null,
  naDecidedAt: null,
  naDecidedByUserId: null,
} satisfies Prisma.RiskMeasureUncheckedUpdateInput;

async function upsertActionPlan(
  tx: Prisma.TransactionClient,
  measure: MeasureWithRelations,
  input: NonNullable<UpdateMeasureInput["actionPlan"]>,
  actor: Actor,
): Promise<string> {
  const { id: requestedId, ...fields } = input;

  if (fields.ownerId) {
    const owner = await tx.user.findFirst({
      where: { id: fields.ownerId, organizationId: actor.orgId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!owner) throw new MeasureError("Pilote introuvable dans votre organisation.");
  }

  let existing = measure.actionPlan;
  if (requestedId && requestedId !== measure.actionPlanId) {
    const requested = await tx.actionPlan.findFirst({
      where: { id: requestedId, organizationId: actor.orgId },
      include: { owner: userName, riskMeasure: { select: { id: true } } },
    });
    if (!requested) throw new MeasureError("Plan d'action introuvable.", 404);
    if (requested.riskMeasure) throw new MeasureError("Ce plan d'action est déjà rattaché à une autre mesure.", 409);
    if (requested.riskId && requested.riskId !== measure.riskId) {
      throw new MeasureError("Ce plan d'action concerne un autre risque.");
    }
    existing = requested;
  } else if (
    existing &&
    measure.reviewStatus !== "TODO" &&
    (existing.status === "DONE" || existing.status === "CANCELED")
  ) {
    // Retour à "À faire" après une action close : une nouvelle action est
    // nécessaire, l'ancienne reste visible dans les plans d'action du risque.
    existing = null;
  }

  const dueDate = fields.dueDate !== undefined ? fields.dueDate : existing?.dueDate;
  const dueDateType = fields.dueDateType ?? existing?.dueDateType;
  if (dueDateType === "MANDATORY" && !dueDate) {
    throw new MeasureError("Une date imposée exige une échéance.");
  }

  if (existing) {
    await tx.actionPlan.update({ where: { id: existing.id }, data: { ...fields, riskId: measure.riskId } });
    return existing.id;
  }

  const suggestion = suggestPriority(measure.risk);
  const created = await tx.actionPlan.create({
    data: {
      ...fields,
      organizationId: actor.orgId,
      riskId: measure.riskId,
      type: "PREVENTIVE",
      title: fields.title ?? measure.description.slice(0, 200),
      priority: fields.priority ?? suggestion.priority,
      // Le motif proposé ne vaut que pour la priorité proposée.
      priorityReason:
        fields.priorityReason ??
        (fields.priority === undefined || fields.priority === suggestion.priority ? suggestion.reason : null),
    },
  });
  return created.id;
}

/**
 * Si le risque n'a plus aucune mesure à l'efficacité vérifiée, sa cotation
 * résiduelle abaissée n'est plus justifiée : elle revient à la cotation brute.
 * À n'appeler qu'après la perte d'une efficacité vérifiée.
 */
export async function resetUnjustifiedResidual(
  tx: Prisma.TransactionClient,
  riskId: string,
  actor: Actor,
): Promise<boolean> {
  const risk = await tx.risk.findUniqueOrThrow({
    where: { id: riskId },
    include: { measures: { select: { reviewStatus: true, efficacyVerified: true } } },
  });
  const riskLevel = effectiveRiskLevel(risk);
  if (hasVerifiedEfficacy(risk.measures) || (!isResidualLowered(risk) && riskLevel === risk.riskLevel)) return false;

  await tx.risk.update({
    where: { id: riskId },
    data: {
      residualFrequency: risk.grossFrequency,
      residualGravity: risk.grossGravity,
      residualMastery: risk.grossMastery,
      residualRisk: risk.grossRisk,
      riskLevel,
    },
  });
  await tx.auditLog.create({
    data: {
      organizationId: actor.orgId,
      userId: actor.userId,
      action: "RISK_RESIDUAL_RESET",
      resource: "risk",
      resourceId: riskId,
      details: {
        reason: "Plus aucune mesure à l'efficacité vérifiée",
        previous: {
          residualFrequency: risk.residualFrequency,
          residualGravity: risk.residualGravity,
          residualMastery: risk.residualMastery,
          residualRisk: risk.residualRisk,
          riskLevel: risk.riskLevel,
        },
      },
    },
  });
  return true;
}

/**
 * Applique une transition ou une correction, et la journalise. À appeler dans
 * une transaction : toute erreur doit annuler l'ensemble.
 */
export async function applyMeasureUpdate(
  tx: Prisma.TransactionClient,
  measure: MeasureWithRelations,
  input: UpdateMeasureInput,
  actor: Actor,
  { bulk = false }: { bulk?: boolean } = {},
): Promise<{ measure: MeasureWithRelations; residualRiskReset: boolean }> {
  const now = new Date();
  const check = validateMeasureUpdate(measure.reviewStatus, input, now);
  if (!check.allowed) throw new MeasureError(check.reason ?? "Transition refusée.");

  const target = input.reviewStatus ?? measure.reviewStatus;
  const entering = target !== measure.reviewStatus;

  // Une approbation ne porte que sur un contenu donné, jamais sur "la
  // mesure" en général : un employé (permission risks.update, contrairement
  // à risks.validate réservé au responsable de site) pouvait remplacer la
  // description d'une mesure déjà au statut DONE avec efficacité vérifiée
  // sans que cette vérification ne soit jamais invalidée — le tampon du
  // responsable restait affiché sur un contenu qu'il n'a jamais revu.
  // CLEARED_DECISION ci-dessus ne couvre que le changement de statut
  // (`entering`), pas la correction en place dans le même statut —
  // trouvaille Vercel "Employees can replace verified measures without
  // invalidating manager approval" (2026-12-27).
  const descriptionChanged = input.description !== undefined && input.description !== measure.description;
  const invalidatesApproval = !entering && descriptionChanged && measure.efficacyVerified;

  const data: Prisma.RiskMeasureUncheckedUpdateInput = {
    ...(entering ? CLEARED_DECISION : {}),
    ...(invalidatesApproval ? { efficacyVerified: false, efficacyVerifiedAt: null, efficacyVerifiedByUserId: null } : {}),
    reviewStatus: target,
    description: input.description,
    comment: input.comment,
    hazardPresent: input.hazardPresent,
  };

  if (target === "DONE") {
    if (entering) {
      data.completedAt = now;
      data.completedByUserId = actor.userId;
    }
    if (input.completedAt) data.completedAt = input.completedAt;
    if (input.completionJustification !== undefined) data.completionJustification = input.completionJustification;
    if (input.verificationRequired !== undefined) data.verificationRequired = input.verificationRequired;
    // Comparé à l'état effectif après invalidation éventuelle ci-dessus, pas
    // à l'ancien : sans cela, un responsable qui re-confirme
    // efficacyVerified: true dans la même requête que la modification du
    // contenu serait ignoré (true !== true), laissant un horodatage/
    // approbateur périmés au lieu d'enregistrer sa nouvelle décision.
    const previousEfficacyVerified = invalidatesApproval ? false : measure.efficacyVerified;
    if (input.efficacyVerified !== undefined && input.efficacyVerified !== previousEfficacyVerified) {
      data.efficacyVerified = input.efficacyVerified;
      data.efficacyVerifiedAt = input.efficacyVerified ? now : null;
      data.efficacyVerifiedByUserId = input.efficacyVerified ? actor.userId : null;
    }
  }

  if (target === "NOT_APPLICABLE" && (entering || input.naJustification !== undefined || input.naReviewDate)) {
    if (input.naJustification !== undefined) data.naJustification = input.naJustification;
    if (input.naReviewDate) data.naReviewDate = input.naReviewDate;
    data.naDecidedAt = now;
    data.naDecidedByUserId = actor.userId;
  }

  // Hors "À faire", le plan déjà rattaché reste lié : il documente comment la
  // mesure a été réalisée et sera retrouvé si elle repasse "À faire".
  if (target === "TODO" && (entering || input.actionPlan)) {
    data.actionPlanId = await upsertActionPlan(tx, measure, input.actionPlan ?? {}, actor);
  }

  const updated = await tx.riskMeasure.update({ where: { id: measure.id }, data, include: measureInclude });

  await tx.auditLog.create({
    data: {
      organizationId: actor.orgId,
      userId: actor.userId,
      action: "RISK_MEASURE_REVIEW_UPDATE",
      resource: "RiskMeasure",
      resourceId: measure.id,
      details: toJson({
        previousStatus: measure.reviewStatus,
        newStatus: updated.reviewStatus,
        bulk,
        previous: snapshot(measure),
        next: snapshot(updated),
      }),
    },
  });

  const residualRiskReset =
    measure.efficacyVerified && !updated.efficacyVerified
      ? await resetUnjustifiedResidual(tx, measure.riskId, actor)
      : false;

  return { measure: updated, residualRiskReset };
}

export async function deleteMeasure(
  tx: Prisma.TransactionClient,
  measure: MeasureWithRelations,
  actor: Actor,
): Promise<{ residualRiskReset: boolean }> {
  await tx.riskMeasure.delete({ where: { id: measure.id } });
  await tx.auditLog.create({
    data: {
      organizationId: actor.orgId,
      userId: actor.userId,
      action: "RISK_MEASURE_DELETE",
      resource: "RiskMeasure",
      resourceId: measure.id,
      details: toJson({ previous: snapshot(measure) }),
    },
  });
  return {
    residualRiskReset: measure.efficacyVerified ? await resetUnjustifiedResidual(tx, measure.riskId, actor) : false,
  };
}
