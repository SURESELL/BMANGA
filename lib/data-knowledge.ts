import { createHash } from "crypto";
import { NextResponse } from "next/server";

/**
 * Arrêt par capacité (HANDOFF V3.1) : le parcours DATA est désactivé par
 * défaut. Bertrand peut le couper instantanément en retirant la variable,
 * sans déploiement de code.
 */
export function isDataParcoursEnabled(): boolean {
  return process.env.DATA_PARCOURS_ENABLED === "true";
}

export function dataParcoursDisabledResponse(): NextResponse {
  return NextResponse.json({ error: "Le parcours DATA n'est pas activé sur cette organisation." }, { status: 403 });
}

/**
 * Coupe-circuit dédié à la lecture IA (DEC-10), distinct du parcours DATA
 * lui-même : permet de garder le dépôt/la revue manuels actifs tout en
 * désactivant instantanément la lecture automatisée, sans redéploiement.
 */
export function isDataAiReadingEnabled(): boolean {
  return process.env.DATA_AI_READING_ENABLED === "true";
}

export function dataAiReadingDisabledResponse(): NextResponse {
  return NextResponse.json({ error: "La lecture par IA n'est pas activée." }, { status: 403 });
}

export interface GuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Empreinte de dédoublonnage par organisation (DATA : une même source
 * déposée deux fois ne crée pas une deuxième entrée). Normalise avant
 * hachage pour ignorer les variations triviales de casse/espaces.
 */
export function computeSourceFingerprint(origin: string, reference: string, url?: string | null): string {
  const normalized = `${origin}|${reference.trim().toLowerCase()}|${(url ?? "").trim().toLowerCase()}`;
  return createHash("sha256").update(normalized).digest("hex");
}

export interface FetchAttemptResult {
  lastFetchedAt: Date;
  lastSuccessAt: Date | null;
  stale: boolean;
}

/**
 * DATA-05 : une indisponibilité ne doit jamais masquer la date de la
 * dernière réussite réelle — seule lastFetchedAt avance, lastSuccessAt ne
 * bouge que sur un succès effectif.
 */
export function recordFetchAttempt(
  source: { lastFetchedAt: Date | null; lastSuccessAt: Date | null },
  success: boolean,
  now: Date = new Date(),
): FetchAttemptResult {
  return {
    lastFetchedAt: now,
    lastSuccessAt: success ? now : source.lastSuccessAt,
    stale: !success,
  };
}

/**
 * DATA-06 + DATA-03 : aucune proposition ne peut naître d'un extrait
 * illisible, en attente de revue, ou dont la source a été invalidée depuis.
 */
export function canCreatePropositionFromExtract(extract: {
  readable: boolean;
  requiresReview: boolean;
  invalidatedAt: Date | null;
}): GuardResult {
  if (extract.invalidatedAt) {
    return { allowed: false, reason: "La source de cet extrait a été invalidée : aucune nouvelle proposition n'est possible." };
  }
  if (!extract.readable || extract.requiresReview) {
    return { allowed: false, reason: "Cet extrait nécessite une revue humaine avant toute proposition." };
  }
  return { allowed: true };
}

const AI_READ_THROTTLE_MS = 10_000;

/**
 * Un appel réel et facturé à l'API Anthropic : un double-clic ou un
 * rafraîchissement accidentel ne doit pas déclencher deux lectures coup sur
 * coup sur la même source (DEC-10, maîtrise des coûts).
 */
export function isAiReadThrottled(lastReadAt: Date | null, now: Date = new Date()): boolean {
  if (!lastReadAt) return false;
  return now.getTime() - lastReadAt.getTime() < AI_READ_THROTTLE_MS;
}
