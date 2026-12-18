import { describe, expect, it } from "vitest";
import { canSubmitEffectivenessReview, canCloseNonConformity } from "@/lib/capa";

describe("canSubmitEffectivenessReview", () => {
  it("refuse sans aucune action CAPA", () => {
    const result = canSubmitEffectivenessReview([]);
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/au moins une action/);
  });

  it("refuse tant qu'une action est encore TODO ou IN_PROGRESS", () => {
    expect(canSubmitEffectivenessReview([{ status: "DONE" }, { status: "TODO" }]).allowed).toBe(false);
    expect(canSubmitEffectivenessReview([{ status: "IN_PROGRESS" }]).allowed).toBe(false);
  });

  it("autorise quand toutes les actions sont DONE ou CANCELED", () => {
    expect(canSubmitEffectivenessReview([{ status: "DONE" }, { status: "CANCELED" }]).allowed).toBe(true);
    expect(canSubmitEffectivenessReview([{ status: "DONE" }]).allowed).toBe(true);
  });
});

describe("canCloseNonConformity", () => {
  it("refuse sans verdict", () => {
    expect(canCloseNonConformity({ effectivenessVerdict: null }).allowed).toBe(false);
  });

  it("refuse avec un verdict défavorable", () => {
    const result = canCloseNonConformity({ effectivenessVerdict: "NOT_EFFECTIVE" });
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/revue d'efficacité favorable/);
  });

  it("autorise seulement avec un verdict EFFECTIVE", () => {
    expect(canCloseNonConformity({ effectivenessVerdict: "EFFECTIVE" }).allowed).toBe(true);
  });
});
