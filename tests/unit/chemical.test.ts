import { describe, expect, it } from "vitest";
import {
  canMarkProductSubstituted,
  canTransitionChemicalProductStatus,
  nextSafetyDataSheetVersion,
} from "@/lib/chemical";

describe("canTransitionChemicalProductStatus", () => {
  it("autorise ACTIVE -> SUBSTITUTED", () => {
    expect(canTransitionChemicalProductStatus("ACTIVE", "SUBSTITUTED")).toEqual({ allowed: true });
  });

  it("autorise ACTIVE -> WITHDRAWN", () => {
    expect(canTransitionChemicalProductStatus("ACTIVE", "WITHDRAWN")).toEqual({ allowed: true });
  });

  it("autorise de rester sur le même statut", () => {
    expect(canTransitionChemicalProductStatus("ACTIVE", "ACTIVE")).toEqual({ allowed: true });
  });

  it("refuse de quitter SUBSTITUTED", () => {
    const result = canTransitionChemicalProductStatus("SUBSTITUTED", "ACTIVE");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/définitif/i);
  });

  it("refuse de quitter WITHDRAWN", () => {
    const result = canTransitionChemicalProductStatus("WITHDRAWN", "SUBSTITUTED");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/définitif/i);
  });
});

describe("nextSafetyDataSheetVersion", () => {
  it("retourne 1 quand aucune fiche n'existe", () => {
    expect(nextSafetyDataSheetVersion([])).toBe(1);
  });

  it("retourne le maximum existant + 1", () => {
    expect(nextSafetyDataSheetVersion([{ version: 1 }, { version: 3 }, { version: 2 }])).toBe(4);
  });
});

describe("canMarkProductSubstituted", () => {
  it("autorise sans condition un statut cible différent de SUBSTITUTED", () => {
    expect(canMarkProductSubstituted("WITHDRAWN", [])).toEqual({ allowed: true });
  });

  it("refuse SUBSTITUTED sans aucune revue de substitution", () => {
    const result = canMarkProductSubstituted("SUBSTITUTED", []);
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/revue de substitution/i);
  });

  it("refuse SUBSTITUTED si la seule revue conclut à NOT_POSSIBLE", () => {
    const result = canMarkProductSubstituted("SUBSTITUTED", [{ conclusion: "NOT_POSSIBLE" }]);
    expect(result.allowed).toBe(false);
  });

  it("refuse SUBSTITUTED si la seule revue conclut à PLANNED", () => {
    const result = canMarkProductSubstituted("SUBSTITUTED", [{ conclusion: "PLANNED" }]);
    expect(result.allowed).toBe(false);
  });

  it("autorise SUBSTITUTED dès qu'une revue a conclu à SUBSTITUTED", () => {
    const result = canMarkProductSubstituted("SUBSTITUTED", [
      { conclusion: "NOT_POSSIBLE" },
      { conclusion: "SUBSTITUTED" },
    ]);
    expect(result).toEqual({ allowed: true });
  });
});
