import { describe, expect, it } from "vitest";
import {
  canTransitionInvestigationStatus,
  canCompleteInvestigation,
  hasActiveInvestigation,
} from "@/lib/investigations";

describe("canTransitionInvestigationStatus", () => {
  it("autorise la progression linéaire OPEN → IN_PROGRESS → COMPLETED → CLOSED", () => {
    expect(canTransitionInvestigationStatus("OPEN", "IN_PROGRESS").allowed).toBe(true);
    expect(canTransitionInvestigationStatus("IN_PROGRESS", "COMPLETED").allowed).toBe(true);
    expect(canTransitionInvestigationStatus("COMPLETED", "CLOSED").allowed).toBe(true);
  });

  it("autorise de rester sur le même statut (mise à jour de champs sans transition)", () => {
    expect(canTransitionInvestigationStatus("IN_PROGRESS", "IN_PROGRESS").allowed).toBe(true);
  });

  it("autorise de sauter une étape vers l'avant", () => {
    expect(canTransitionInvestigationStatus("OPEN", "COMPLETED").allowed).toBe(true);
  });

  it("refuse de revenir en arrière", () => {
    const result = canTransitionInvestigationStatus("COMPLETED", "IN_PROGRESS");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/revenir en arrière/);
  });

  it("refuse toute transition depuis CLOSED, y compris vers un statut \"ultérieur\"", () => {
    const result = canTransitionInvestigationStatus("CLOSED", "OPEN");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/définitive/);
  });
});

describe("canCompleteInvestigation", () => {
  it("refuse sans causes racines ni conclusions", () => {
    expect(canCompleteInvestigation({}).allowed).toBe(false);
  });

  it("refuse si l'un des deux champs est vide ou blanc", () => {
    expect(canCompleteInvestigation({ rootCauses: "Défaut de formation", findings: "   " }).allowed).toBe(false);
    expect(canCompleteInvestigation({ rootCauses: "", findings: "Conclusion détaillée" }).allowed).toBe(false);
  });

  it("autorise quand les deux champs sont renseignés", () => {
    expect(
      canCompleteInvestigation({ rootCauses: "Défaut de formation", findings: "Conclusion détaillée" }).allowed
    ).toBe(true);
  });
});

describe("hasActiveInvestigation", () => {
  it("renvoie false sans aucune enquête", () => {
    expect(hasActiveInvestigation([])).toBe(false);
  });

  it("renvoie false si toutes les enquêtes sont CLOSED", () => {
    expect(hasActiveInvestigation([{ status: "CLOSED" }, { status: "CLOSED" }])).toBe(false);
  });

  it("renvoie true si au moins une enquête n'est pas CLOSED", () => {
    expect(hasActiveInvestigation([{ status: "CLOSED" }, { status: "OPEN" }])).toBe(true);
    expect(hasActiveInvestigation([{ status: "IN_PROGRESS" }])).toBe(true);
  });
});
