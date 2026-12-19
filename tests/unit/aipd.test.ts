import { describe, expect, it } from "vitest";
import { canActivateWithAipd, canEditAipd, canValidateAipd } from "@/lib/aipd";

describe("canValidateAipd", () => {
  const complete = {
    necessity: "Nécessaire pour la finalité X",
    proportionality: "Proportionné car minimisé",
    risksDescription: "Risque de ré-identification",
    mitigationMeasures: "Pseudonymisation",
    residualRisk: "LOW" as const,
  };

  it("autorise la validation quand toutes les sections sont renseignées", () => {
    expect(canValidateAipd(complete)).toEqual({ allowed: true });
  });

  it("refuse sans analyse de nécessité", () => {
    const result = canValidateAipd({ ...complete, necessity: "" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/nécessité/i);
  });

  it("refuse sans analyse de proportionnalité", () => {
    const result = canValidateAipd({ ...complete, proportionality: null });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/proportionnalité/i);
  });

  it("refuse sans description des risques", () => {
    const result = canValidateAipd({ ...complete, risksDescription: "   " });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/risques/i);
  });

  it("refuse sans mesures de réduction", () => {
    const result = canValidateAipd({ ...complete, mitigationMeasures: undefined });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/mesures/i);
  });

  it("refuse sans risque résiduel statué", () => {
    const result = canValidateAipd({ ...complete, residualRisk: undefined });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/risque résiduel/i);
  });
});

describe("canEditAipd", () => {
  it("autorise l'édition en brouillon", () => {
    expect(canEditAipd("DRAFT")).toEqual({ allowed: true });
  });

  it("refuse l'édition une fois validée", () => {
    const result = canEditAipd("VALIDATED");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/définitive/i);
  });
});

describe("canActivateWithAipd", () => {
  it("autorise l'activation quand aucune AIPD n'est requise", () => {
    expect(canActivateWithAipd(false, null)).toEqual({ allowed: true });
  });

  it("refuse l'activation si une AIPD est requise mais absente", () => {
    const result = canActivateWithAipd(true, null);
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/AIPD/);
  });

  it("refuse l'activation si l'AIPD existe mais n'est pas validée", () => {
    const result = canActivateWithAipd(true, { status: "DRAFT" });
    expect(result.allowed).toBe(false);
  });

  it("autorise l'activation si l'AIPD requise est validée", () => {
    expect(canActivateWithAipd(true, { status: "VALIDATED" })).toEqual({ allowed: true });
  });
});
