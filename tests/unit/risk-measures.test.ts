import { describe, expect, it } from "vitest";
import {
  canBulkReview,
  canLowerResidualRisk,
  effectiveRiskLevel,
  isAssignmentMissing,
  isNaReviewDue,
  isResidualLowered,
  isUrgentMeasure,
  measureDisplayLabel,
  measureProgress,
  sortByUrgency,
  suggestPriority,
  validateMeasureUpdate,
} from "@/lib/risk-measures";

const NOW = new Date("2026-12-23T10:00:00Z");
const TOMORROW = new Date("2026-12-24T00:00:00Z");
const gross = { grossFrequency: 4, grossGravity: 4, grossMastery: 1 };
const same = { ...gross, residualFrequency: 4, residualGravity: 4, residualMastery: 1 };
const lowered = { ...same, residualMastery: 2 };
const done = { reviewStatus: "DONE" as const, efficacyVerified: false };
const verified = { reviewStatus: "DONE" as const, efficacyVerified: true };

describe("canLowerResidualRisk", () => {
  it("refuse la baisse sans aucune mesure, ou avec des mesures non vérifiées", () => {
    expect(canLowerResidualRisk(lowered, []).allowed).toBe(false);
    const refused = canLowerResidualRisk(lowered, [done]);
    expect(refused.allowed).toBe(false);
    expect(refused.reason).toContain("efficacité vérifiée");
  });

  it("autorise la baisse dès qu'une mesure a une efficacité vérifiée", () => {
    expect(canLowerResidualRisk(lowered, [done, verified]).allowed).toBe(true);
  });

  it("n'exige rien quand la cotation résiduelle ne baisse pas", () => {
    expect(canLowerResidualRisk(same, []).allowed).toBe(true);
    expect(canLowerResidualRisk({ ...same, residualFrequency: 5 }, []).allowed).toBe(true);
  });

  it("détecte une baisse par fréquence ou gravité, y compris masquée par l'arrondi", () => {
    expect(isResidualLowered({ ...same, residualFrequency: 3 })).toBe(true);
    expect(isResidualLowered({ ...same, residualGravity: 3 })).toBe(true);
    // 2×2/3 = 1,33 et 1×2/2 = 1 : même score arrondi (1), risque pourtant plus bas.
    expect(
      isResidualLowered({
        grossFrequency: 2, grossGravity: 2, grossMastery: 3,
        residualFrequency: 1, residualGravity: 2, residualMastery: 2,
      }),
    ).toBe(true);
  });
});

describe("validateMeasureUpdate", () => {
  it("exige un justificatif non vide pour « Fait »", () => {
    expect(validateMeasureUpdate("TO_REVIEW", { reviewStatus: "DONE" }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { reviewStatus: "DONE", completionJustification: "  " }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { reviewStatus: "DONE", completionJustification: "PV" }, NOW).allowed).toBe(true);
  });

  it("exige justification et date future de réexamen pour « NA »", () => {
    const na = { reviewStatus: "NOT_APPLICABLE" as const };
    expect(validateMeasureUpdate("TO_REVIEW", na, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { ...na, naJustification: "x" }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { ...na, naReviewDate: TOMORROW }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { ...na, naJustification: "x", naReviewDate: NOW }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { ...na, naJustification: "x", naReviewDate: TOMORROW }, NOW).allowed).toBe(true);
  });

  it("permet de corriger un champ sans tout ressaisir, mais pas de le vider", () => {
    expect(validateMeasureUpdate("DONE", { verificationRequired: true }, NOW).allowed).toBe(true);
    expect(validateMeasureUpdate("DONE", { completionJustification: "" }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("NOT_APPLICABLE", { naJustification: "" }, NOW).allowed).toBe(false);
  });

  it("refuse les champs d'un autre état, dont l'efficacité hors « Fait »", () => {
    expect(validateMeasureUpdate("TO_REVIEW", { efficacyVerified: true }, NOW).allowed).toBe(false);
    expect(validateMeasureUpdate("TO_REVIEW", { reviewStatus: "TODO", naJustification: "x" }, NOW).allowed).toBe(false);
  });

  it("refuse une date de réalisation future et autorise toujours l'annulation", () => {
    const input = { reviewStatus: "DONE" as const, completionJustification: "PV", completedAt: new Date("2027-01-10") };
    expect(validateMeasureUpdate("TO_REVIEW", input, NOW).allowed).toBe(false);
    for (const from of ["DONE", "TODO", "NOT_APPLICABLE"] as const) {
      expect(validateMeasureUpdate(from, { reviewStatus: "TO_REVIEW" }, NOW).allowed).toBe(true);
    }
  });
});

describe("signalements", () => {
  it("affectation manquante : « À faire » sans plan ou sans pilote uniquement", () => {
    expect(isAssignmentMissing({ reviewStatus: "TODO", actionPlan: null })).toBe(true);
    expect(isAssignmentMissing({ reviewStatus: "TODO", actionPlan: { ownerId: null } })).toBe(true);
    expect(isAssignmentMissing({ reviewStatus: "TODO", actionPlan: { ownerId: "u1" } })).toBe(false);
    expect(isAssignmentMissing({ reviewStatus: "DONE", actionPlan: { ownerId: null } })).toBe(false);
  });

  it("réexamen NA échu", () => {
    expect(isNaReviewDue({ reviewStatus: "NOT_APPLICABLE", naReviewDate: "2026-12-01" }, NOW)).toBe(true);
    expect(isNaReviewDue({ reviewStatus: "NOT_APPLICABLE", naReviewDate: TOMORROW }, NOW)).toBe(false);
  });

  it("affiche « Réalisé, à vérifier » tant que l'efficacité n'est pas vérifiée", () => {
    expect(measureDisplayLabel({ ...done, verificationRequired: true })).toBe("Réalisé, à vérifier");
    expect(measureDisplayLabel({ ...done, verificationRequired: false })).toBe("Fait");
    expect(measureDisplayLabel({ ...verified, verificationRequired: true })).toBe("Fait, efficacité vérifiée");
  });
});

describe("risques critiques et urgences", () => {
  it("bloque Fait et NA en lot sur un risque critique seulement", () => {
    expect(canBulkReview("CRITICAL", "DONE").allowed).toBe(false);
    expect(canBulkReview("CRITICAL", "NOT_APPLICABLE").allowed).toBe(false);
    expect(canBulkReview("CRITICAL", "TODO").allowed).toBe(true);
    expect(canBulkReview("HIGH", "DONE").allowed).toBe(true);
  });

  it("retient le niveau le plus élevé entre le stocké et celui de la cotation brute", () => {
    expect(effectiveRiskLevel({ riskLevel: "LOW", grossRisk: 25 })).toBe("CRITICAL");
    expect(effectiveRiskLevel({ riskLevel: "HIGH", grossRisk: 1 })).toBe("HIGH");
  });

  it("place les revues urgentes en tête, critiques d'abord", () => {
    const m = (id: string, reviewStatus: "TO_REVIEW" | "DONE", riskLevel: "LOW" | "HIGH" | "CRITICAL") => ({
      id, reviewStatus, naReviewDate: null, risk: { riskLevel, grossRisk: 1 },
    });
    const sorted = sortByUrgency([
      m("bas", "TO_REVIEW", "LOW"), m("crit-fait", "DONE", "CRITICAL"),
      m("haut", "TO_REVIEW", "HIGH"), m("crit", "TO_REVIEW", "CRITICAL"),
    ]);
    expect(sorted.map((x) => x.id)).toEqual(["crit", "haut", "crit-fait", "bas"]);
    expect(isUrgentMeasure(sorted[2])).toBe(false);
  });

  it("propose une priorité motivée selon le niveau", () => {
    expect(suggestPriority({ riskLevel: "CRITICAL", grossRisk: 25 })).toEqual({
      priority: 1,
      reason: "Risque de niveau critique (cotation brute 25).",
    });
    expect(suggestPriority({ riskLevel: "NEGLIGIBLE", grossRisk: 1 }).priority).toBe(5);
  });

  it("compte séparément avancement de la revue et maîtrise effective", () => {
    expect(measureProgress([done, verified, { reviewStatus: "TO_REVIEW", efficacyVerified: false }])).toEqual({
      total: 3, reviewed: 2, effective: 1,
    });
  });
});
