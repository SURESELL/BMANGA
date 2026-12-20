export const CHEMICAL_PRODUCT_STATUS_ORDER = ["ACTIVE", "SUBSTITUTED", "WITHDRAWN"] as const;
export type ChemicalProductStatusLike = (typeof CHEMICAL_PRODUCT_STATUS_ORDER)[number];

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Cycle de vie volontairement simple : ACTIVE -> SUBSTITUTED | WITHDRAWN.
 * Les deux états de sortie sont définitifs : un produit substitué ou
 * retiré ne redevient pas ACTIVE (une reprise d'usage se retrace par un
 * nouveau produit, pas par la réouverture de l'ancien).
 */
export function canTransitionChemicalProductStatus(
  current: ChemicalProductStatusLike,
  next: ChemicalProductStatusLike,
): GuardResult {
  if (current === next) return { allowed: true };
  if (current !== "ACTIVE") {
    return { allowed: false, reason: "Un produit substitué ou retiré est définitif : son statut ne peut plus changer." };
  }
  return { allowed: true };
}

/**
 * Calcule le numéro de la prochaine version de FDS à partir des versions
 * existantes d'un produit (1 si aucune n'existe encore) — même principe
 * que nextConsentVersionNumber pour le RGPD.
 */
export function nextSafetyDataSheetVersion(existingVersions: { version: number }[]): number {
  if (existingVersions.length === 0) {
    return 1;
  }
  return Math.max(...existingVersions.map((v) => v.version)) + 1;
}

export interface SubstitutionReviewConclusionLike {
  conclusion: "NOT_POSSIBLE" | "PLANNED" | "SUBSTITUTED";
}

/**
 * Un produit ne peut être marqué comme substitué que si une revue de
 * substitution a explicitement conclu à une substitution effective : une
 * simple intention ("PLANNED") ou une impossibilité ne suffisent pas.
 */
export function canMarkProductSubstituted(
  targetStatus: ChemicalProductStatusLike,
  substitutionReviews: SubstitutionReviewConclusionLike[],
): GuardResult {
  if (targetStatus !== "SUBSTITUTED") {
    return { allowed: true };
  }
  const hasConfirmedSubstitution = substitutionReviews.some((r) => r.conclusion === "SUBSTITUTED");
  if (!hasConfirmedSubstitution) {
    return {
      allowed: false,
      reason: "Marquer ce produit comme substitué nécessite une revue de substitution ayant conclu à une substitution effective.",
    };
  }
  return { allowed: true };
}
