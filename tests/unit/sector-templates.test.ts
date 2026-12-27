import { describe, expect, it } from "vitest";
import { SECTOR_TEMPLATES, findSectorTemplate } from "@/lib/duerp/sector-templates";

// Codes danger réellement seedés (prisma/seed.ts) : toute dérive entre les
// deux doit être détectée ici plutôt qu'au moment de la génération (hazardId
// resterait silencieusement undefined sinon, voir hazardIdByCode.get(...)
// dans app/api/risks/generate-from-sector/route.ts).
const SEEDED_HAZARD_CODES = new Set([
  "CHUTE_PLAIN_PIED", "CHUTE_HAUTEUR", "MANUTENTION", "TMS", "CHIMIQUE",
  "BIOLOGIQUE", "ELECTRIQUE", "INCENDIE", "MACHINES", "RPS", "BRUIT",
  "VIBRATIONS", "ROUTIER", "ATEX", "RAYONNEMENTS", "AMBIANCE_THERMIQUE",
]);

describe("catalogue de risques par secteur (lib/duerp/sector-templates.ts)", () => {
  it("chaque modèle a une clé et un libellé de secteur uniques", () => {
    const keys = SECTOR_TEMPLATES.map((t) => t.key);
    const labels = SECTOR_TEMPLATES.map((t) => t.sectorLabel);
    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("chaque risque référence un code de danger réellement seedé", () => {
    for (const template of SECTOR_TEMPLATES) {
      for (const risk of template.risks) {
        expect(SEEDED_HAZARD_CODES.has(risk.hazardCode), `${template.key}: code inconnu ${risk.hazardCode}`).toBe(true);
      }
    }
  });

  it("chaque cotation par défaut respecte les bornes du barème (F 1-5, G 1-5, M 1-3)", () => {
    for (const template of SECTOR_TEMPLATES) {
      for (const risk of template.risks) {
        expect(risk.grossFrequency, template.key).toBeGreaterThanOrEqual(1);
        expect(risk.grossFrequency, template.key).toBeLessThanOrEqual(5);
        expect(risk.grossGravity, template.key).toBeGreaterThanOrEqual(1);
        expect(risk.grossGravity, template.key).toBeLessThanOrEqual(5);
        expect(risk.grossMastery, template.key).toBeGreaterThanOrEqual(1);
        expect(risk.grossMastery, template.key).toBeLessThanOrEqual(3);
      }
    }
  });

  it("chaque risque propose au moins une mesure de prévention et une description non vide", () => {
    for (const template of SECTOR_TEMPLATES) {
      expect(template.risks.length, template.key).toBeGreaterThan(0);
      for (const risk of template.risks) {
        expect(risk.measures.length, `${template.key}/${risk.hazardCode}`).toBeGreaterThan(0);
        expect(risk.hazardDescription.trim().length, template.key).toBeGreaterThan(0);
        expect(risk.situationDangereux.trim().length, template.key).toBeGreaterThan(0);
        for (const measure of risk.measures) {
          expect(measure.trim().length, `${template.key}/${risk.hazardCode}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("findSectorTemplate retrouve un modèle par libellé exact de secteur et renvoie undefined sinon", () => {
    expect(findSectorTemplate("Bureaux / Tertiaire")?.key).toBe("BUREAUX");
    expect(findSectorTemplate("Atelier automobile / Garage")?.key).toBe("ATELIER_AUTO");
    expect(findSectorTemplate("Autre")).toBeUndefined();
    expect(findSectorTemplate(null)).toBeUndefined();
    expect(findSectorTemplate(undefined)).toBeUndefined();
    expect(findSectorTemplate("Secteur inexistant")).toBeUndefined();
  });
});
