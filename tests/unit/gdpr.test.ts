import { describe, it, expect } from "vitest";
import { canActivateProcessingActivity, canTransitionProcessingActivityStatus } from "@/lib/gdpr";

describe("canActivateProcessingActivity", () => {
  const complete = {
    purpose: "Gestion de la paie",
    dataSubjectCategories: "Salariés",
    dataCategories: ["identité", "coordonnées"],
    retentionPeriod: "5 ans",
    crossBorderTransfer: false,
  };

  it("refuse si la finalité est vide", () => {
    const result = canActivateProcessingActivity({ ...complete, purpose: "  " });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/finalité/i);
  });

  it("refuse si les catégories de personnes concernées sont vides", () => {
    const result = canActivateProcessingActivity({ ...complete, dataSubjectCategories: "" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/personnes concernées/i);
  });

  it("refuse si aucune catégorie de données n'est renseignée", () => {
    const result = canActivateProcessingActivity({ ...complete, dataCategories: [] });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/données personnelles/i);
  });

  it("refuse si la durée de conservation est vide", () => {
    const result = canActivateProcessingActivity({ ...complete, retentionPeriod: "" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/conservation/i);
  });

  it("accepte un traitement complet sans transfert hors UE", () => {
    expect(canActivateProcessingActivity(complete).allowed).toBe(true);
  });

  it("refuse un transfert hors UE sans pays destinataire", () => {
    const result = canActivateProcessingActivity({
      ...complete,
      crossBorderTransfer: true,
      transferCountries: [],
      transferSafeguards: "Clauses contractuelles types",
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/pays destinataires/i);
  });

  it("refuse un transfert hors UE sans garanties documentées", () => {
    const result = canActivateProcessingActivity({
      ...complete,
      crossBorderTransfer: true,
      transferCountries: ["États-Unis"],
      transferSafeguards: "  ",
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/garanties/i);
  });

  it("accepte un transfert hors UE correctement documenté", () => {
    const result = canActivateProcessingActivity({
      ...complete,
      crossBorderTransfer: true,
      transferCountries: ["États-Unis"],
      transferSafeguards: "Clauses contractuelles types de la Commission européenne",
    });
    expect(result.allowed).toBe(true);
  });
});

describe("canTransitionProcessingActivityStatus", () => {
  it("autorise un statut identique (no-op)", () => {
    expect(canTransitionProcessingActivityStatus("DRAFT", "DRAFT").allowed).toBe(true);
    expect(canTransitionProcessingActivityStatus("ACTIVE", "ACTIVE").allowed).toBe(true);
  });

  it("autorise DRAFT -> ACTIVE", () => {
    expect(canTransitionProcessingActivityStatus("DRAFT", "ACTIVE").allowed).toBe(true);
  });

  it("autorise DRAFT -> ARCHIVED (abandon d'un brouillon)", () => {
    expect(canTransitionProcessingActivityStatus("DRAFT", "ARCHIVED").allowed).toBe(true);
  });

  it("autorise ACTIVE -> ARCHIVED", () => {
    expect(canTransitionProcessingActivityStatus("ACTIVE", "ARCHIVED").allowed).toBe(true);
  });

  it("refuse ACTIVE -> DRAFT", () => {
    const result = canTransitionProcessingActivityStatus("ACTIVE", "DRAFT");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/brouillon/i);
  });

  it("refuse tout depuis ARCHIVED", () => {
    expect(canTransitionProcessingActivityStatus("ARCHIVED", "DRAFT").allowed).toBe(false);
    expect(canTransitionProcessingActivityStatus("ARCHIVED", "ACTIVE").allowed).toBe(false);
  });
});
