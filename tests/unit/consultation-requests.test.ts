import { describe, expect, it } from "vitest";
import {
  isMandateApproachingEnd,
  isDurationValid,
  daysUntil,
  MANDATE_RENEWAL_WINDOW_MS,
  MIN_CONSULTATION_DURATION_MINUTES,
} from "@/lib/consultation-requests";

describe("isMandateApproachingEnd", () => {
  it("ne déclenche rien sans validUntil", () => {
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: null })).toBe(false);
  });

  it("ne déclenche rien pour un mandat révoqué", () => {
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "REVOKED", validUntil: soon })).toBe(false);
  });

  it("ne déclenche rien si la fin est hors fenêtre (> 30 jours)", () => {
    const far = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: far })).toBe(false);
  });

  it("déclenche si la fin est dans les 30 prochains jours", () => {
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: soon })).toBe(true);
  });

  it("déclenche encore si le mandat vient d'expirer (dans la fenêtre passée)", () => {
    const justExpired = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: justExpired })).toBe(true);
  });

  it("ne déclenche plus si le mandat a expiré il y a plus de 30 jours", () => {
    const longExpired = new Date(Date.now() - MANDATE_RENEWAL_WINDOW_MS - 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: longExpired })).toBe(false);
  });
});

describe("isDurationValid", () => {
  it("refuse une durée inférieure à 2h", () => {
    expect(isDurationValid(119)).toBe(false);
    expect(isDurationValid(0)).toBe(false);
  });

  it("accepte exactement la durée minimale", () => {
    expect(isDurationValid(MIN_CONSULTATION_DURATION_MINUTES)).toBe(true);
  });

  it("accepte une durée supérieure", () => {
    expect(isDurationValid(240)).toBe(true);
  });

  it("refuse une valeur non finie", () => {
    expect(isDurationValid(NaN)).toBe(false);
  });
});

describe("daysUntil", () => {
  it("calcule un nombre de jours positif pour une date future", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const future = new Date("2026-01-11T00:00:00Z");
    expect(daysUntil(future, now)).toBe(10);
  });

  it("calcule un nombre de jours négatif pour une date passée", () => {
    const now = new Date("2026-01-11T00:00:00Z");
    const past = new Date("2026-01-01T00:00:00Z");
    expect(daysUntil(past, now)).toBe(-10);
  });
});
