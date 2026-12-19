// Enquête formelle (PRE-F03 du gap-matrix) : règles de cycle de vie,
// séparées des routes API pour rester testables sans base de données.

export const INVESTIGATION_STATUS_ORDER = ["OPEN", "IN_PROGRESS", "COMPLETED", "CLOSED"] as const;
export type InvestigationStatusLike = (typeof INVESTIGATION_STATUS_ORDER)[number];

interface GuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Le cycle de vie d'une enquête est strictement linéaire
 * (OPEN → IN_PROGRESS → COMPLETED → CLOSED) : jamais de retour en arrière,
 * jamais de saut qui contournerait une étape. Une fois CLOSED, l'enquête
 * est définitive (il faut en ouvrir une nouvelle plutôt que la rouvrir).
 */
export function canTransitionInvestigationStatus(
  current: InvestigationStatusLike,
  next: InvestigationStatusLike
): GuardResult {
  if (current === next) return { allowed: true };
  if (current === "CLOSED") {
    return { allowed: false, reason: "Une enquête clôturée est définitive : elle ne peut pas être rouverte." };
  }
  const currentIndex = INVESTIGATION_STATUS_ORDER.indexOf(current);
  const nextIndex = INVESTIGATION_STATUS_ORDER.indexOf(next);
  if (nextIndex < currentIndex) {
    return { allowed: false, reason: "Impossible de revenir en arrière dans le cycle de vie d'une enquête." };
  }
  return { allowed: true };
}

/**
 * Passer à COMPLETED ou CLOSED exige que les causes racines et les
 * conclusions aient été renseignées — une enquête ne se termine pas sans
 * trace de ce qu'elle a trouvé.
 */
export function canCompleteInvestigation(data: {
  rootCauses?: string | null;
  findings?: string | null;
}): GuardResult {
  if (!data.rootCauses?.trim() || !data.findings?.trim()) {
    return {
      allowed: false,
      reason: "Les causes racines et les conclusions doivent être renseignées avant de terminer ou clôturer l'enquête.",
    };
  }
  return { allowed: true };
}

/**
 * Un incident n'a qu'une seule enquête active à la fois (status != CLOSED) :
 * on en ouvre une nouvelle seulement après avoir clôturé la précédente,
 * pour éviter deux enquêtes concurrentes sur le même incident.
 */
export function hasActiveInvestigation(existing: { status: string }[]): boolean {
  return existing.some((inv) => inv.status !== "CLOSED");
}
