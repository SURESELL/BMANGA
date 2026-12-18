import { describe, expect, it } from "vitest";
import {
  generateMfaSecret,
  verifyTotpCode,
  generateBackupCodes,
  hashBackupCode,
  consumeBackupCode,
  MfaRequiredSignin,
  MfaInvalidSignin,
} from "@/lib/mfa";
import * as OTPAuth from "otpauth";

function codeFor(secretBase32: string): string {
  return new OTPAuth.TOTP({
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  }).generate();
}

describe("TOTP (double authentification)", () => {
  it("accepte le code courant généré pour le même secret", () => {
    const secret = generateMfaSecret();
    expect(verifyTotpCode(secret, codeFor(secret))).toBe(true);
  });

  it("rejette un code généré pour un secret différent", () => {
    const secretA = generateMfaSecret();
    const secretB = generateMfaSecret();
    expect(verifyTotpCode(secretA, codeFor(secretB))).toBe(false);
  });

  it("rejette un format invalide avant même de tenter la vérification", () => {
    const secret = generateMfaSecret();
    expect(verifyTotpCode(secret, "abcdef")).toBe(false);
    expect(verifyTotpCode(secret, "12345")).toBe(false);
    expect(verifyTotpCode(secret, "")).toBe(false);
  });

  it("génère des secrets distincts à chaque appel", () => {
    const a = generateMfaSecret();
    const b = generateMfaSecret();
    expect(a).not.toEqual(b);
  });
});

describe("codes de secours", () => {
  it("génère le nombre de codes demandé, au format lisible, tous distincts", () => {
    const codes = generateBackupCodes(8);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    for (const code of codes) {
      expect(code).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/);
    }
  });

  it("consomme un code valide une seule fois (retiré de la liste retournée)", () => {
    const codes = generateBackupCodes(3);
    const hashed = codes.map(hashBackupCode);

    const remaining = consumeBackupCode(hashed, codes[1]);
    expect(remaining).not.toBeNull();
    expect(remaining).toHaveLength(2);
    expect(remaining).not.toContain(hashed[1]);

    // Le même code, retenté contre la liste déjà mise à jour, échoue.
    expect(consumeBackupCode(remaining!, codes[1])).toBeNull();
  });

  it("rejette un code inconnu sans modifier la liste", () => {
    const codes = generateBackupCodes(3);
    const hashed = codes.map(hashBackupCode);
    expect(consumeBackupCode(hashed, "00000-00000")).toBeNull();
  });

  it("n'est pas sensible à la casse ni aux espaces superflus", () => {
    const codes = generateBackupCodes(1);
    const hashed = codes.map(hashBackupCode);
    const padded = `  ${codes[0].toUpperCase()}  `;
    expect(consumeBackupCode(hashed, padded)).not.toBeNull();
  });
});

describe("erreurs de connexion MFA", () => {
  it("MfaRequiredSignin porte le code distinctif 'mfa_required'", () => {
    expect(new MfaRequiredSignin().code).toBe("mfa_required");
  });

  it("MfaInvalidSignin porte le code distinctif 'mfa_invalid'", () => {
    expect(new MfaInvalidSignin().code).toBe("mfa_invalid");
  });
});
