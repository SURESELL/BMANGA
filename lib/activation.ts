import { randomBytes, createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { hashPassword } from "@/lib/password";
import { escapeHtml } from "@/lib/api-utils";

/**
 * Lien d'activation à usage unique (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2 :
 * "Jamais de mot de passe transmis"). Remplace l'ancien mot de passe
 * temporaire affiché une seule fois à la création d'un utilisateur. Le
 * nouvel utilisateur définit lui-même son mot de passe via /activate.
 */
export const ACTIVATION_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours

export function generateActivationToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return { token, tokenHash };
}

export function hashActivationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Mot de passe aléatoire, haché, jamais communiqué ni affiché : personne ne
 * le connaît avant que l'utilisateur en définisse un à lui via le lien
 * d'activation. Remplace generateTemporaryPassword() dans les flux de
 * création d'utilisateur.
 */
export async function generateUncommunicatedPasswordHash(): Promise<string> {
  return hashPassword(randomBytes(32).toString("hex"));
}

/** Crée le jeton d'activation pour un utilisateur, dans une transaction Prisma. */
export async function createActivationToken(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<string> {
  const { token, tokenHash } = generateActivationToken();
  await tx.activationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + ACTIVATION_TOKEN_TTL_MS),
    },
  });
  return token;
}

export function buildActivationUrl(token: string): string {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${appUrl}/activate?token=${token}`;
}

/** Envoie l'e-mail d'activation. Jamais de mot de passe dans le corps du message. */
export async function sendActivationEmail(
  to: string,
  token: string,
  context: { recipientName?: string; orgOrCabinetName?: string } = {}
): Promise<{ sent: boolean; simulated: boolean }> {
  const activationUrl = buildActivationUrl(token);
  const hello = context.recipientName ? `Bonjour ${escapeHtml(context.recipientName)},` : "Bonjour,";
  const contextLine = context.orgOrCabinetName
    ? `<p>Un accès à PREUVIA 360 vous a été créé pour <strong>${escapeHtml(context.orgOrCabinetName)}</strong>.</p>`
    : "";

  return sendEmail({
    to,
    subject: "Activez votre compte PREUVIA 360",
    html: `<p>${hello}</p>${contextLine}<p>Cliquez sur ce lien pour activer votre compte et définir votre mot de passe (valable 7 jours, usage unique) :</p><p><a href="${activationUrl}">${activationUrl}</a></p><p>Si vous n'êtes pas à l'origine de cette demande, ignorez ce message : aucun accès ne sera créé sans activation.</p>`,
  });
}

/**
 * Renvoi d'invitation : révoque tout jeton non consommé existant pour cet
 * utilisateur et en émet un nouveau. Utilisé quand le lien précédent a
 * expiré ou n'a pas été reçu.
 */
export async function reissueActivationToken(userId: string): Promise<string> {
  await db.activationToken.updateMany({
    where: { userId, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  const { token, tokenHash } = generateActivationToken();
  await db.activationToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + ACTIVATION_TOKEN_TTL_MS),
    },
  });
  return token;
}

/** Révocation manuelle d'un lien d'activation non consommé (sans en émettre un nouveau). */
export async function revokeActivationToken(userId: string): Promise<number> {
  const result = await db.activationToken.updateMany({
    where: { userId, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}
