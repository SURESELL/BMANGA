import { describe, expect, it, vi } from "vitest";
import {
  canCreatePropositionFromExtract,
  computeSourceFingerprint,
  isAiReadThrottled,
  isDataAiReadingEnabled,
  isDataParcoursEnabled,
  recordFetchAttempt,
} from "@/lib/data-knowledge";

describe("computeSourceFingerprint", () => {
  it("produit la même empreinte pour la même source (insensible à la casse et aux espaces)", () => {
    const a = computeSourceFingerprint("WEB", "  Code du travail Art. L.4121-1  ", "https://Example.com/x");
    const b = computeSourceFingerprint("WEB", "code du travail art. l.4121-1", "https://example.com/x");
    expect(a).toBe(b);
  });

  it("produit une empreinte différente pour une origine différente", () => {
    const a = computeSourceFingerprint("WEB", "Même référence");
    const b = computeSourceFingerprint("INTERNAL", "Même référence");
    expect(a).not.toBe(b);
  });
});

describe("recordFetchAttempt (DATA-05 : web indisponible -> date du cache visible)", () => {
  it("avance lastFetchedAt mais conserve lastSuccessAt sur un échec", () => {
    const previousSuccess = new Date("2026-12-01T10:00:00Z");
    const now = new Date("2026-12-23T10:00:00Z");
    const result = recordFetchAttempt({ lastFetchedAt: previousSuccess, lastSuccessAt: previousSuccess }, false, now);
    expect(result.lastFetchedAt).toEqual(now);
    expect(result.lastSuccessAt).toEqual(previousSuccess);
    expect(result.stale).toBe(true);
  });

  it("avance les deux dates sur un succès", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    const result = recordFetchAttempt({ lastFetchedAt: null, lastSuccessAt: null }, true, now);
    expect(result.lastFetchedAt).toEqual(now);
    expect(result.lastSuccessAt).toEqual(now);
    expect(result.stale).toBe(false);
  });

  it("reste périmé si aucune réussite n'a jamais eu lieu, même sur un nouvel échec", () => {
    const result = recordFetchAttempt({ lastFetchedAt: null, lastSuccessAt: null }, false);
    expect(result.lastSuccessAt).toBeNull();
    expect(result.stale).toBe(true);
  });
});

describe("canCreatePropositionFromExtract (DATA-06 + DATA-03)", () => {
  it("autorise un extrait lisible, non invalidé", () => {
    expect(canCreatePropositionFromExtract({ readable: true, requiresReview: false, invalidatedAt: null })).toEqual({ allowed: true });
  });

  it("refuse un extrait illisible : revue obligatoire", () => {
    const result = canCreatePropositionFromExtract({ readable: false, requiresReview: true, invalidatedAt: null });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/revue/i);
  });

  it("refuse un extrait dont la source a été invalidée depuis", () => {
    const result = canCreatePropositionFromExtract({ readable: true, requiresReview: false, invalidatedAt: new Date() });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/invalidée/i);
  });
});

describe("isDataParcoursEnabled (arrêt par capacité)", () => {
  it("est désactivé par défaut si la variable n'est pas 'true'", () => {
    vi.stubEnv("DATA_PARCOURS_ENABLED", "");
    expect(isDataParcoursEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });

  it("s'active uniquement sur la valeur exacte 'true'", () => {
    vi.stubEnv("DATA_PARCOURS_ENABLED", "true");
    expect(isDataParcoursEnabled()).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("isAiReadThrottled (maîtrise des coûts, DEC-10)", () => {
  it("n'est pas throttlé sans lecture précédente", () => {
    expect(isAiReadThrottled(null)).toBe(false);
  });

  it("est throttlé juste après une lecture", () => {
    const now = new Date("2026-12-23T10:00:10Z");
    const lastRead = new Date("2026-12-23T10:00:05Z");
    expect(isAiReadThrottled(lastRead, now)).toBe(true);
  });

  it("n'est plus throttlé passé le délai", () => {
    const now = new Date("2026-12-23T10:00:15Z");
    const lastRead = new Date("2026-12-23T10:00:00Z");
    expect(isAiReadThrottled(lastRead, now)).toBe(false);
  });
});

describe("isDataAiReadingEnabled (coupe-circuit dédié, DEC-10)", () => {
  it("est désactivé par défaut si la variable n'est pas 'true'", () => {
    vi.stubEnv("DATA_AI_READING_ENABLED", "");
    expect(isDataAiReadingEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });

  it("s'active uniquement sur la valeur exacte 'true', indépendamment de DATA_PARCOURS_ENABLED", () => {
    vi.stubEnv("DATA_PARCOURS_ENABLED", "true");
    vi.stubEnv("DATA_AI_READING_ENABLED", "true");
    expect(isDataAiReadingEnabled()).toBe(true);
    vi.unstubAllEnvs();
  });
});
