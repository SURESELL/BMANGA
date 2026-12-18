import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { randomBytes, createHash } from "crypto";
// Importé depuis @auth/core directement (et non "next-auth") : le barrel
// "next-auth" entraîne tout son code spécifique à Next.js (dont next/server),
// ce qui casse sa résolution hors du runtime applicatif (ex : Vitest).
import { CredentialsSignin } from "@auth/core/errors";

const ISSUER = "PREUVIA DUERP";
const BACKUP_CODE_COUNT = 8;

/**
 * Déclenché par le provider Credentials (lib/auth.ts) quand le mot de passe
 * est correct mais que le compte a la MFA activée et qu'aucun code n'a
 * encore été soumis. `code` (contrairement à `type`) n'est pas filtré par
 * Auth.js avant d'atteindre le client (voir @auth/core/index.js), ce qui
 * permet au formulaire de connexion de distinguer ce cas d'un mot de passe
 * réellement incorrect sans répéter la validation du mot de passe.
 */
export class MfaRequiredSignin extends CredentialsSignin {
  code = "mfa_required";
}

/** Mot de passe correct, code TOTP/secours fourni mais invalide. */
export class MfaInvalidSignin extends CredentialsSignin {
  code = "mfa_invalid";
}

export function generateMfaSecret(): string {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

function buildTotp(secretBase32: string, email: string): OTPAuth.TOTP {
  return new OTPAuth.TOTP({
    issuer: ISSUER,
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export async function generateQrCodeDataUrl(secretBase32: string, email: string): Promise<string> {
  const uri = buildTotp(secretBase32, email).toString();
  return QRCode.toDataURL(uri);
}

/** Accepte une fenêtre de ±1 période (30s) pour absorber le décalage d'horloge usuel. */
export function verifyTotpCode(secretBase32: string, token: string): boolean {
  if (!/^\d{6}$/.test(token)) return false;
  const delta = buildTotp(secretBase32, "verify").validate({ token, window: 1 });
  return delta !== null;
}

/** Codes de secours : haute entropie, format lisible "xxxx-xxxx", affichés une seule fois. */
export function generateBackupCodes(count: number = BACKUP_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(5).toString("hex"); // 10 caractères hexadécimaux
    return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
  });
}

export function hashBackupCode(code: string): string {
  return createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}

/**
 * Vérifie un code de secours contre la liste hachée stockée et retourne la
 * liste mise à jour (code consommé retiré) si trouvé, sinon `null`. Usage
 * unique par code : le retrait doit être persisté par l'appelant.
 */
export function consumeBackupCode(hashedCodes: string[], candidate: string): string[] | null {
  const hash = hashBackupCode(candidate);
  const index = hashedCodes.indexOf(hash);
  if (index === -1) return null;
  return [...hashedCodes.slice(0, index), ...hashedCodes.slice(index + 1)];
}
