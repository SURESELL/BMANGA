export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

export interface ConsentVersionInput {
  title: string | null | undefined;
  content: string | null | undefined;
}

function isBlank(value: string | null | undefined): boolean {
  return !value || value.trim().length === 0;
}

/**
 * Publier une nouvelle version de consentement exige un titre et un texte :
 * c'est ce texte que les personnes concernées devront accepter.
 */
export function canPublishConsentVersion(data: ConsentVersionInput): GuardResult {
  if (isBlank(data.title)) {
    return { allowed: false, reason: "Le titre de la version de consentement est obligatoire." };
  }
  if (isBlank(data.content)) {
    return { allowed: false, reason: "Le texte de la version de consentement est obligatoire." };
  }
  return { allowed: true };
}

/**
 * Calcule le numéro de la prochaine version à partir des versions
 * existantes d'un traitement (1 si aucune n'existe encore).
 */
export function nextConsentVersionNumber(existingVersions: { version: number }[]): number {
  if (existingVersions.length === 0) {
    return 1;
  }
  return Math.max(...existingVersions.map((v) => v.version)) + 1;
}

/**
 * Un consentement donné pour une version qui a depuis été remplacée
 * (supersededAt renseigné) ou révoqué n'est plus valable : la personne
 * doit re-consentir à la version actuelle.
 */
export function isConsentCurrentlyValid(record: {
  revokedAt: Date | null;
  consentVersion: { supersededAt: Date | null };
}): boolean {
  return record.revokedAt === null && record.consentVersion.supersededAt === null;
}

/**
 * On ne peut consentir qu'à la version actuellement en vigueur d'un
 * traitement (celle qui n'a pas encore été remplacée) — jamais à une
 * version historique.
 */
export function canConsentToVersion(version: { supersededAt: Date | null }): GuardResult {
  if (version.supersededAt !== null) {
    return { allowed: false, reason: "Impossible de consentir à une version de consentement qui a été remplacée." };
  }
  return { allowed: true };
}
