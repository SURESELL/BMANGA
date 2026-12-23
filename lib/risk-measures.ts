import type { RiskLevel } from "@/types";
import { getRiskLevel } from "./utils";

// Règles pures de la revue des mesures de prévention (cahier des charges §4,
// "Validation à trois états"). Aucun accès base ici : ce module est partagé
// entre les routes API, les composants client et les tests unitaires.

export const MEASURE_REVIEW_STATUSES = ["TO_REVIEW", "DONE", "TODO", "NOT_APPLICABLE"] as const;
export type MeasureReviewStatusLike = (typeof MEASURE_REVIEW_STATUSES)[number];

export const MEASURE_STATUS_LABELS: Record<MeasureReviewStatusLike, string> = {
  TO_REVIEW: "À examiner",
  DONE: "Fait",
  TODO: "À faire",
  NOT_APPLICABLE: "Non applicable",
};

export type DueDateType = "RECOMMENDED" | "MANDATORY";
export const DUE_DATE_TYPE_LABELS: Record<DueDateType, string> = {
  RECOMMENDED: "Délai conseillé",
  MANDATORY: "Date imposée",
};

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

const LEVEL_ORDER: RiskLevel[] = ["NEGLIGIBLE", "LOW", "MEDIUM", "HIGH", "CRITICAL"];

export function riskLevelRank(level: RiskLevel): number {
  return LEVEL_ORDER.indexOf(level);
}

/**
 * Niveau retenu pour l'urgence et les garde-fous : le plus élevé entre le
 * `riskLevel` stocké et celui déduit de la cotation brute. Le `riskLevel`
 * stocké n'est pas recalculé quand la cotation brute est modifiée ; s'y fier
 * seul laisserait passer un risque affiché "Critique" dans /risks.
 */
export function effectiveRiskLevel(risk: { riskLevel: RiskLevel; grossRisk: number }): RiskLevel {
  const fromScore = getRiskLevel(risk.grossRisk);
  return riskLevelRank(fromScore) > riskLevelRank(risk.riskLevel) ? fromScore : risk.riskLevel;
}

// ── Efficacité et baisse du risque résiduel ──────────────────────────────

export interface RiskScores {
  grossFrequency: number;
  grossGravity: number;
  grossMastery: number;
  residualFrequency: number;
  residualGravity: number;
  residualMastery: number;
}

export interface EfficacyLike {
  reviewStatus: MeasureReviewStatusLike;
  efficacyVerified: boolean;
}

export function hasVerifiedEfficacy(measures: EfficacyLike[]): boolean {
  return measures.some((m) => m.reviewStatus === "DONE" && m.efficacyVerified);
}

/**
 * Vrai si la cotation résiduelle est plus favorable que la brute : meilleure
 * maîtrise, ou score plus bas. Le score est comparé avant arrondi, pour
 * qu'une baisse masquée par l'arrondi soit tout de même détectée.
 */
export function isResidualLowered(risk: RiskScores): boolean {
  return (
    risk.residualMastery > risk.grossMastery ||
    risk.residualFrequency * risk.residualGravity * risk.grossMastery <
      risk.grossFrequency * risk.grossGravity * risk.residualMastery
  );
}

export const EFFICACY_REQUIRED_MESSAGE =
  "Seule une efficacité vérifiée autorise la baisse du risque : aucune mesure de ce risque n'a d'efficacité vérifiée.";

/**
 * `risk` porte la cotation résiduelle envisagée. Une cotation résiduelle qui
 * ne baisse pas par rapport à la brute est toujours acceptée.
 */
export function canLowerResidualRisk(risk: RiskScores, measures: EfficacyLike[]): GuardResult {
  if (!isResidualLowered(risk) || hasVerifiedEfficacy(measures)) return { allowed: true };
  return { allowed: false, reason: EFFICACY_REQUIRED_MESSAGE };
}

// ── Transitions ──────────────────────────────────────────────────────────

export interface MeasureUpdateFields {
  reviewStatus?: MeasureReviewStatusLike;
  completedAt?: Date;
  completionJustification?: string;
  verificationRequired?: boolean;
  efficacyVerified?: boolean;
  naJustification?: string;
  naReviewDate?: Date;
  actionPlan?: { id?: string; dueDate?: Date | null; dueDateType?: DueDateType };
}

const BRANCH_FIELDS = {
  DONE: ["completedAt", "completionJustification", "verificationRequired", "efficacyVerified"],
  TODO: ["actionPlan"],
  NOT_APPLICABLE: ["naJustification", "naReviewDate"],
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Valide une mise à jour selon l'état visé (l'état courant si `reviewStatus`
 * est omis : simple correction). Les champs obligatoires sont exigés à
 * l'entrée dans l'état, et ne peuvent pas être vidés ensuite.
 */
export function validateMeasureUpdate(
  current: MeasureReviewStatusLike,
  input: MeasureUpdateFields,
  now: Date = new Date(),
): GuardResult {
  const target = input.reviewStatus ?? current;
  const entering = target !== current;

  for (const [branch, fields] of Object.entries(BRANCH_FIELDS)) {
    if (branch === target) continue;
    const misplaced = fields.find((f) => input[f] !== undefined);
    if (misplaced) {
      return {
        allowed: false,
        reason: `Le champ « ${misplaced} » ne concerne pas l'état « ${MEASURE_STATUS_LABELS[target]} ».`,
      };
    }
  }

  if (target === "DONE") {
    if ((entering || input.completionJustification !== undefined) && !input.completionJustification?.trim()) {
      return { allowed: false, reason: "Un justificatif de réalisation est obligatoire pour l'état « Fait »." };
    }
    // Un jour de tolérance : une date saisie sans heure est lue à minuit UTC,
    // déjà "demain" pour un utilisateur situé à l'est de Greenwich.
    if (input.completedAt && input.completedAt.getTime() > now.getTime() + DAY_MS) {
      return { allowed: false, reason: "La date de réalisation ne peut pas être dans le futur." };
    }
  }

  if (target === "NOT_APPLICABLE") {
    if ((entering || input.naJustification !== undefined) && !input.naJustification?.trim()) {
      return { allowed: false, reason: "Une justification est obligatoire pour l'état « Non applicable »." };
    }
    if (entering && !input.naReviewDate) {
      return { allowed: false, reason: "Une date de réexamen est obligatoire pour l'état « Non applicable »." };
    }
    if (input.naReviewDate && input.naReviewDate.getTime() <= now.getTime()) {
      return { allowed: false, reason: "La date de réexamen doit être dans le futur." };
    }
  }

  return { allowed: true };
}

/**
 * "Empêcher la validation massive aveugle des risques critiques" : un risque
 * critique se tranche mesure par mesure. Couvre "Fait" et aussi "Non
 * applicable", qui clôt tout autant la revue sans action.
 */
export function canBulkReview(level: RiskLevel, target: MeasureReviewStatusLike): GuardResult {
  if (level === "CRITICAL" && (target === "DONE" || target === "NOT_APPLICABLE")) {
    return {
      allowed: false,
      reason: `Risque critique : le passage à « ${MEASURE_STATUS_LABELS[target]} » doit être décidé individuellement, pas en traitement groupé.`,
    };
  }
  return { allowed: true };
}

// ── Signalements et présentation ─────────────────────────────────────────

/** Une mesure "À faire" sans plan d'action ou sans pilote : à signaler. */
export function isAssignmentMissing(measure: {
  reviewStatus: MeasureReviewStatusLike;
  actionPlan?: { ownerId: string | null } | null;
}): boolean {
  return measure.reviewStatus === "TODO" && !measure.actionPlan?.ownerId;
}

export function isNaReviewDue(
  measure: { reviewStatus: MeasureReviewStatusLike; naReviewDate: Date | string | null },
  now: Date = new Date(),
): boolean {
  return (
    measure.reviewStatus === "NOT_APPLICABLE" &&
    measure.naReviewDate !== null &&
    new Date(measure.naReviewDate).getTime() <= now.getTime()
  );
}

export function measureDisplayLabel(measure: EfficacyLike & { verificationRequired: boolean }): string {
  if (measure.reviewStatus !== "DONE") return MEASURE_STATUS_LABELS[measure.reviewStatus];
  if (measure.efficacyVerified) return "Fait, efficacité vérifiée";
  return measure.verificationRequired ? "Réalisé, à vérifier" : "Fait";
}

/** Priorité proposée (1 = critique, 5 = faible) et son motif, modifiables. */
export function suggestPriority(risk: { riskLevel: RiskLevel; grossRisk: number }): { priority: number; reason: string } {
  const level = effectiveRiskLevel(risk);
  const labels: Record<RiskLevel, string> = {
    NEGLIGIBLE: "négligeable",
    LOW: "faible",
    MEDIUM: "moyen",
    HIGH: "élevé",
    CRITICAL: "critique",
  };
  return {
    priority: LEVEL_ORDER.length - riskLevelRank(level),
    reason: `Risque de niveau ${labels[level]} (cotation brute ${risk.grossRisk}).`,
  };
}

export interface MeasureProgress {
  total: number;
  /** Avancement de la revue : mesures sorties de "À examiner". */
  reviewed: number;
  /** Maîtrise effective : mesures réalisées dont l'efficacité est vérifiée. */
  effective: number;
}

/** Deux indicateurs volontairement séparés, jamais fusionnés en un seul taux. */
export function measureProgress(measures: EfficacyLike[]): MeasureProgress {
  return {
    total: measures.length,
    reviewed: measures.filter((m) => m.reviewStatus !== "TO_REVIEW").length,
    effective: measures.filter((m) => m.reviewStatus === "DONE" && m.efficacyVerified).length,
  };
}

export interface UrgencyLike {
  reviewStatus: MeasureReviewStatusLike;
  naReviewDate: Date | string | null;
  risk: { riskLevel: RiskLevel; grossRisk: number };
}

/** Revue encore attendue (ou réexamen échu) sur un risque élevé ou critique. */
export function isUrgentMeasure(m: UrgencyLike, now: Date = new Date()): boolean {
  return (
    (m.reviewStatus === "TO_REVIEW" || isNaReviewDue(m, now)) &&
    riskLevelRank(effectiveRiskLevel(m.risk)) >= riskLevelRank("HIGH")
  );
}

/** Urgences d'abord, puis niveau de risque décroissant, puis revues en attente. */
export function sortByUrgency<T extends UrgencyLike>(measures: T[], now: Date = new Date()): T[] {
  return [...measures].sort(
    (a, b) =>
      Number(isUrgentMeasure(b, now)) - Number(isUrgentMeasure(a, now)) ||
      riskLevelRank(effectiveRiskLevel(b.risk)) - riskLevelRank(effectiveRiskLevel(a.risk)) ||
      Number(b.reviewStatus === "TO_REVIEW") - Number(a.reviewStatus === "TO_REVIEW"),
  );
}
