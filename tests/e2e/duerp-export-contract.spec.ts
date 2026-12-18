import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Vérifie en conditions réelles le "Contrat de l'export" du CDC PREUVIA 360
// V2.2 (parcours témoin) : un risque créé est bien rattaché au DUERP
// courant (sinon l'export affiche toujours zéro risque — bug pré-existant
// corrigé dans cette même session), l'export PDF enregistre un condensat
// SHA-256 et émet first_value_achieved une seule fois par organisation.

const suffix = `e2e-export-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("l'export PDF du DUERP rattache les risques, enregistre un condensat et n'émet first_value_achieved qu'une fois", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  const orgBefore = await page.request.get("/api/organizations/me").then((r) => r.json());
  expect(orgBefore.firstValueAchievedAt).toBeNull();

  const duerp = await page.request
    .post("/api/duerp", { data: { year: 2026 } })
    .then((r) => r.json());

  // Aucune unité de travail n'est transmise : il n'existe aujourd'hui aucun
  // moyen (API ou UI) d'en créer une dans ce dépôt — voir le signalement
  // dans docs/HANDOFF.md. Le champ est optionnel côté backend, donc ce
  // scénario reste représentatif de ce qu'un utilisateur réel peut faire.
  const risk = await page.request
    .post("/api/risks", {
      data: {
        hazardDescription: "Chute de hauteur sur poste E2E",
        grossFrequency: 3,
        grossGravity: 4,
        grossMastery: 1,
      },
    })
    .then((r) => r.json());

  // Le risque doit maintenant apparaître dans le DUERP courant : sans le
  // correctif, aucun code de ce dépôt ne faisait jamais ce rattachement.
  const duerpAfterRisk = await page.request.get(`/api/duerp/${duerp.id}`).then((r) => r.json());
  expect(duerpAfterRisk.risks.map((r: { id: string }) => r.id)).toContain(risk.id);

  await page.request.post("/api/action-plans", {
    data: { title: "Installer une ligne de vie", riskId: risk.id, priority: 1 },
  });

  const exportRes = await page.request.get(`/api/duerp/${duerp.id}/export/pdf`);
  expect(exportRes.ok()).toBeTruthy();
  expect(exportRes.headers()["content-type"]).toBe("application/pdf");
  const pdfBytes = await exportRes.body();
  expect(pdfBytes.length).toBeGreaterThan(500);

  const duerpAfterExport = await page.request.get(`/api/duerp/${duerp.id}`).then((r) => r.json());
  expect(duerpAfterExport.lastExportHash).toMatch(/^[0-9a-f]{64}$/);
  expect(duerpAfterExport.lastExportedAt).not.toBeNull();

  const orgAfterFirstExport = await page.request.get("/api/organizations/me").then((r) => r.json());
  expect(orgAfterFirstExport.firstValueAchievedAt).not.toBeNull();

  // Un deuxième export ne doit pas réécraser first_value_achieved (posé une
  // seule fois), même si le condensat, lui, est bien mis à jour.
  const firstTimestamp = orgAfterFirstExport.firstValueAchievedAt;
  await page.request.get(`/api/duerp/${duerp.id}/export/pdf`);
  const orgAfterSecondExport = await page.request.get("/api/organizations/me").then((r) => r.json());
  expect(orgAfterSecondExport.firstValueAchievedAt).toBe(firstTimestamp);
});
