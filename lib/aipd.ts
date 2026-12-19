export type AipdStatus = "DRAFT" | "VALIDATED";
export type AipdResidualRisk = "LOW" | "MEDIUM" | "HIGH";

export interface AipdCompletenessInput {
  necessity: string | null | undefined;
  proportionality: string | null | undefined;
  risksDescription: string | null | undefined;
  mitigationMeasures: string | null | undefined;
  residualRisk: AipdResidualRisk | null | undefined;
}

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

/**
 * Une AIPD ne peut être validée que si les quatre sections obligatoires
 * de l'analyse (art. 35 RGPD : nécessité/proportionnalité, risques,
 * mesures de réduction) sont renseignées et qu'un niveau de risque
 * résiduel a été statué.
 */
export function canValidateAipd(data: AipdCompletenessInput): GuardResult {
  if (isBlank(data.necessity)) {
    return { allowed: false, reason: "L'analyse de nécessité et de proportionnalité (nécessité) est obligatoire avant validation." };
  }
  if (isBlank(data.proportionality)) {
    return { allowed: false, reason: "L'analyse de proportionnalité est obligatoire avant validation." };
  }
  if (isBlank(data.risksDescription)) {
    return { allowed: false, reason: "La description des risques pour les personnes concernées est obligatoire avant validation." };
  }
  if (isBlank(data.mitigationMeasures)) {
    return { allowed: false, reason: "Les mesures envisagées pour réduire les risques sont obligatoires avant validation." };
  }
  if (!data.residualRisk) {
    return { allowed: false, reason: "Le niveau de risque résiduel doit être statué avant validation." };
  }
  return { allowed: true };
}

/**
 * Une AIPD validée est définitive : si le traitement évolue de façon
 * significative, la décision de refaire une analyse est une décision
 * juridique du client, pas une automatisation de l'outil.
 */
export function canEditAipd(status: AipdStatus): GuardResult {
  if (status === "VALIDATED") {
    return { allowed: false, reason: "Une AIPD validée est définitive et ne peut plus être modifiée." };
  }
  return { allowed: true };
}

/**
 * Un traitement marqué comme nécessitant une AIPD ne peut être publié
 * (passage à ACTIVE) que si son AIPD existe et est validée.
 */
export function canActivateWithAipd(
  requiresAipd: boolean,
  aipd: { status: AipdStatus } | null,
): GuardResult {
  if (!requiresAipd) {
    return { allowed: true };
  }
  if (!aipd || aipd.status !== "VALIDATED") {
    return {
      allowed: false,
      reason: "Ce traitement est marqué comme nécessitant une analyse d'impact (AIPD) : elle doit être validée avant toute publication.",
    };
  }
  return { allowed: true };
}
