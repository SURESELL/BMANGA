import { createHmac, randomBytes } from "crypto";
import { sendEmail } from "@/lib/email";
import { escapeHtml, safeCompare } from "@/lib/api-utils";

/**
 * Preuve que l'adresse e-mail d'un compte a réellement été reçue par son
 * titulaire — ni l'inscription libre (/register, mot de passe choisi par
 * le déclarant lui-même, aucune vérification) ni l'invitation (isActive
 * posé à true avant toute activation) ne le garantissaient. Sans cette
 * preuve, un compte "ORG_ADMIN" dont personne n'a jamais contrôlé la
 * boîte mail (inscription avec l'adresse de quelqu'un d'autre, invitation
 * jamais ouverte par son destinataire) continuait de recevoir les alertes
 * d'incident critique (lib/critical-incident-alert.ts) — un attaquant
 * pouvait ainsi bombarder n'importe quelle adresse e-mail en créant des
 * incidents graves en rafale dans une organisation où cette adresse
 * figure, sans qu'elle n'ait jamais rien confirmé (trouvaille Vercel
 * "Critical-incident alerts allow email bombing of unverified signup
 * addresses").
 *
 * Jeton auto-porté (HMAC, sans table dédiée) plutôt qu'un réemploi
 * d'ActivationToken : ce dernier sert à définir un mot de passe, et un
 * jeton de simple vérification qui y serait accepté permettrait de
 * détourner la correction en moyen de réinitialiser le mot de passe d'un
 * compte autrui.
 */
const EMAIL_VERIFICATION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

function secret(): string {
  const value = process.env.NEXTAUTH_SECRET;
  if (!value) throw new Error("NEXTAUTH_SECRET manquant : impossible de signer un jeton de vérification d'e-mail.");
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

export function createEmailVerificationToken(userId: string): string {
  const expiresAt = Date.now() + EMAIL_VERIFICATION_TTL_MS;
  const nonce = randomBytes(8).toString("hex");
  const payload = `${userId}.${expiresAt}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}

/** Retourne l'identifiant utilisateur si le jeton est valide et non expiré, sinon `null`. */
export function verifyEmailVerificationToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [userId, expiresAtRaw, nonce, signature] = parts;
  const payload = `${userId}.${expiresAtRaw}.${nonce}`;
  if (!safeCompare(sign(payload), signature)) return null;

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return null;

  return userId;
}

export function buildEmailVerificationUrl(token: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${appUrl}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
}

/** Envoie l'e-mail de vérification d'adresse. Échec non bloquant (comme sendActivationEmail). */
export async function sendVerificationEmail(
  to: string,
  token: string,
  context: { recipientName?: string } = {}
): Promise<{ sent: boolean; simulated: boolean }> {
  const verificationUrl = buildEmailVerificationUrl(token);
  const hello = context.recipientName ? `Bonjour ${escapeHtml(context.recipientName)},` : "Bonjour,";

  return sendEmail({
    to,
    subject: "Confirmez votre adresse e-mail PREUVIA 360",
    html: `<p>${hello}</p><p>Merci de confirmer votre adresse e-mail en cliquant sur ce lien (valable 7 jours) :</p><p><a href="${verificationUrl}">${verificationUrl}</a></p><p>Si vous n'êtes pas à l'origine de cette inscription, ignorez ce message.</p>`,
  });
}
