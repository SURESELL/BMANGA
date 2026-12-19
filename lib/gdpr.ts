export const PROCESSING_ACTIVITY_STATUS_ORDER = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export type ProcessingActivityStatusLike = (typeof PROCESSING_ACTIVITY_STATUS_ORDER)[number];

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

export interface ProcessingActivityCompleteness {
  purpose?: string | null;
  dataSubjectCategories?: string | null;
  dataCategories?: string[];
  retentionPeriod?: string | null;
  crossBorderTransfer?: boolean;
  transferSafeguards?: string | null;
  transferCountries?: string[];
}

/**
 * Un traitement ne peut être publié (ACTIVE) que si les mentions
 * obligatoires de l'art. 30 RGPD sont renseignées, et — s'il y a un
 * transfert hors UE — que ses garanties sont documentées.
 */
export function canActivateProcessingActivity(data: ProcessingActivityCompleteness): GuardResult {
  if (!data.purpose?.trim()) {
    return { allowed: false, reason: "La finalité du traitement doit être renseignée avant publication." };
  }
  if (!data.dataSubjectCategories?.trim()) {
    return { allowed: false, reason: "Les catégories de personnes concernées doivent être renseignées avant publication." };
  }
  if (!data.dataCategories || data.dataCategories.length === 0) {
    return { allowed: false, reason: "Au moins une catégorie de données personnelles doit être renseignée avant publication." };
  }
  if (!data.retentionPeriod?.trim()) {
    return { allowed: false, reason: "La durée de conservation doit être renseignée avant publication." };
  }
  if (data.crossBorderTransfer) {
    if (!data.transferCountries || data.transferCountries.length === 0) {
      return { allowed: false, reason: "Les pays destinataires doivent être précisés pour un transfert hors UE." };
    }
    if (!data.transferSafeguards?.trim()) {
      return { allowed: false, reason: "Les garanties encadrant le transfert hors UE doivent être documentées avant publication." };
    }
  }
  return { allowed: true };
}

/**
 * Cycle de vie volontairement simple : DRAFT -> ACTIVE -> ARCHIVED.
 * ARCHIVED est définitif (un traitement arrêté se recrée, il ne se
 * "dé-archive" pas). Revenir de ACTIVE à DRAFT romprait la traçabilité
 * d'un traitement déjà publié : interdit. DRAFT -> ARCHIVED (abandon
 * d'un brouillon jamais publié) reste autorisé.
 */
export function canTransitionProcessingActivityStatus(
  current: ProcessingActivityStatusLike,
  next: ProcessingActivityStatusLike
): GuardResult {
  if (current === next) return { allowed: true };
  if (current === "ARCHIVED") {
    return { allowed: false, reason: "Un traitement archivé est définitif : il ne peut pas être réactivé." };
  }
  if (current === "ACTIVE" && next === "DRAFT") {
    return { allowed: false, reason: "Un traitement déjà publié ne peut pas revenir à l'état brouillon." };
  }
  return { allowed: true };
}
