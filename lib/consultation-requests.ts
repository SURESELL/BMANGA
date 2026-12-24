/**
 * Relance de fin de mandat (extension de P0, PREUVIA_360_PROMPT_CLAUDE_CODE.md
 * §2) : quand le mandat consultant d'un client approche de sa fin
 * (ConsultantClientAccess.validUntil), le client est invité à planifier un
 * rendez-vous avec le consultant ou à choisir un abonnement. Fonctions pures
 * centralisant les règles métier, pour être testées indépendamment des routes.
 */

import { sendEmail } from "@/lib/email";
import { escapeHtml } from "@/lib/api-utils";

export const MANDATE_RENEWAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours
export const MIN_CONSULTATION_DURATION_MINUTES = 120; // 2 heures minimum, imposé par Bertrand

export type MandateLike = {
  status: string;
  validUntil: Date | null;
};

/**
 * Un mandat approche de sa fin si validUntil est fixée et tombe dans la
 * fenêtre de relance (30 jours), qu'elle soit encore à venir ou déjà dépassée
 * (mandat expiré mais pas encore renouvelé/converti). Sans validUntil, aucune
 * relance n'est jamais déclenchée.
 */
export function isMandateApproachingEnd(access: MandateLike, now: Date = new Date()): boolean {
  if (access.status !== "ACTIVE" || !access.validUntil) return false;
  const windowStart = new Date(now.getTime() - MANDATE_RENEWAL_WINDOW_MS);
  return access.validUntil.getTime() >= windowStart.getTime()
    && access.validUntil.getTime() <= now.getTime() + MANDATE_RENEWAL_WINDOW_MS;
}

export function daysUntil(date: Date, now: Date = new Date()): number {
  return Math.ceil((date.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

/** Durée minimale d'intervention imposée (2h) — aucune demande en dessous n'est acceptée. */
export function isDurationValid(durationMinutes: number): boolean {
  return Number.isFinite(durationMinutes) && durationMinutes >= MIN_CONSULTATION_DURATION_MINUTES;
}

export const MEETING_MODE_LABELS: Record<string, string> = {
  VIDEO: "Visio",
  PHONE: "Téléphone",
  ON_SITE: "Évaluation sur place",
};

/**
 * Note affichée sur le formulaire de demande — aucun tarif chiffré n'est
 * inventé : Bertrand confirme le coût lors de la validation de la demande.
 */
export const VARIABLE_FEE_NOTICE =
  "Les frais varient selon le mode d'intervention choisi et seront confirmés par le consultant lors de la validation de votre demande.";

/** Prévient le consultant (toujours un contact unique pour l'instant) d'une nouvelle demande PENDING. */
export async function sendConsultationRequestedEmail(
  to: string,
  context: { organizationName: string; meetingModeLabel: string; durationMinutes: number }
): Promise<{ sent: boolean; simulated: boolean }> {
  return sendEmail({
    to,
    subject: `Nouvelle demande de rendez-vous — ${context.organizationName}`,
    html: `<p>Bonjour,</p><p><strong>${escapeHtml(context.organizationName)}</strong> a demandé un rendez-vous (${context.meetingModeLabel}, ${context.durationMinutes} min minimum) suite à la fin prochaine de leur mandat.</p><p>Connectez-vous à votre espace consultant pour confirmer ou décliner cette demande.</p>`,
  });
}

/** Informe le client de la réponse du consultant (confirmation avec date, ou refus motivé). */
export async function sendConsultationRespondedEmail(
  to: string,
  context: { confirmed: true; scheduledAt: Date } | { confirmed: false; reason: string | null }
): Promise<{ sent: boolean; simulated: boolean }> {
  const subject = context.confirmed
    ? "Votre rendez-vous est confirmé"
    : "Votre demande de rendez-vous n'a pas pu être confirmée";
  const html = context.confirmed
    ? `<p>Bonjour,</p><p>Votre rendez-vous est confirmé pour le <strong>${context.scheduledAt.toLocaleString("fr-FR")}</strong>.</p>`
    : `<p>Bonjour,</p><p>Votre demande de rendez-vous n'a pas pu être confirmée.${context.reason ? ` Motif : ${context.reason}` : ""}</p><p>Vous pouvez soumettre une nouvelle demande ou choisir un abonnement depuis votre tableau de bord.</p>`;
  return sendEmail({ to, subject, html });
}
