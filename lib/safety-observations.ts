export const SAFETY_OBSERVATION_STATUS_ORDER = ["OPEN", "REVIEWED", "CLOSED"] as const;
export type SafetyObservationStatusLike = "OPEN" | "REVIEWED" | "ESCALATED" | "CLOSED";

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Cycle de vie : OPEN -> REVIEWED -> CLOSED (progression normale), avec
 * une branche spéciale ESCALATED accessible depuis OPEN ou REVIEWED
 * (la situation justifie finalement un vrai Incident). CLOSED et
 * ESCALATED sont définitifs : une remontée traitée ne se rouvre pas, on
 * en soumet une nouvelle si nécessaire.
 */
export function canTransitionObservationStatus(
  current: SafetyObservationStatusLike,
  next: SafetyObservationStatusLike
): GuardResult {
  if (current === next) return { allowed: true };

  if (current === "CLOSED" || current === "ESCALATED") {
    return { allowed: false, reason: "Une remontée clôturée ou escaladée est définitive : elle ne peut plus changer de statut." };
  }

  if (next === "ESCALATED") {
    return { allowed: true };
  }

  const currentIndex = SAFETY_OBSERVATION_STATUS_ORDER.indexOf(current as (typeof SAFETY_OBSERVATION_STATUS_ORDER)[number]);
  const nextIndex = SAFETY_OBSERVATION_STATUS_ORDER.indexOf(next as (typeof SAFETY_OBSERVATION_STATUS_ORDER)[number]);
  if (nextIndex === -1) {
    return { allowed: false, reason: "Statut inconnu." };
  }
  if (nextIndex < currentIndex) {
    return { allowed: false, reason: "Impossible de revenir en arrière dans le traitement d'une remontée." };
  }
  return { allowed: true };
}

/**
 * Escalader une remontée vers un vrai Incident nécessite de désigner cet
 * incident : pas d'escalade "flottante" sans trace vers l'enquête
 * formelle qui en résulte.
 */
export function canEscalateObservation(data: { escalatedIncidentId?: string | null }): GuardResult {
  if (!data.escalatedIncidentId?.trim()) {
    return { allowed: false, reason: "Un incident doit être désigné pour escalader cette remontée." };
  }
  return { allowed: true };
}
