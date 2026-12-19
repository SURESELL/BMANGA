import { describe, expect, it } from "vitest";
import {
  canConsentToVersion,
  canPublishConsentVersion,
  isConsentCurrentlyValid,
  nextConsentVersionNumber,
} from "@/lib/consent";

describe("canPublishConsentVersion", () => {
  it("autorise avec titre et contenu renseignés", () => {
    expect(canPublishConsentVersion({ title: "Notice v1", content: "Texte complet" })).toEqual({
      allowed: true,
    });
  });

  it("refuse sans titre", () => {
    const result = canPublishConsentVersion({ title: "", content: "Texte" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/titre/i);
  });

  it("refuse sans contenu", () => {
    const result = canPublishConsentVersion({ title: "Notice", content: "   " });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/texte/i);
  });
});

describe("nextConsentVersionNumber", () => {
  it("retourne 1 quand aucune version n'existe", () => {
    expect(nextConsentVersionNumber([])).toBe(1);
  });

  it("retourne le maximum existant + 1", () => {
    expect(nextConsentVersionNumber([{ version: 1 }, { version: 3 }, { version: 2 }])).toBe(4);
  });
});

describe("isConsentCurrentlyValid", () => {
  it("est valide quand ni révoqué ni la version remplacée", () => {
    expect(
      isConsentCurrentlyValid({ revokedAt: null, consentVersion: { supersededAt: null } }),
    ).toBe(true);
  });

  it("n'est plus valide si révoqué", () => {
    expect(
      isConsentCurrentlyValid({ revokedAt: new Date(), consentVersion: { supersededAt: null } }),
    ).toBe(false);
  });

  it("n'est plus valide si la version a été remplacée", () => {
    expect(
      isConsentCurrentlyValid({ revokedAt: null, consentVersion: { supersededAt: new Date() } }),
    ).toBe(false);
  });
});

describe("canConsentToVersion", () => {
  it("autorise de consentir à la version en vigueur", () => {
    expect(canConsentToVersion({ supersededAt: null })).toEqual({ allowed: true });
  });

  it("refuse de consentir à une version remplacée", () => {
    const result = canConsentToVersion({ supersededAt: new Date() });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/remplacée/i);
  });
});
