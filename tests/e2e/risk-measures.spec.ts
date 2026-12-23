import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName, e2eDb } from "./helpers";

// Revue des mesures de prévention (cahier des charges §4) en navigateur réel :
// trois états sans présélection, champs obligatoires bloquants, et refus du
// traitement groupé « Fait » sur un risque critique.

const suffix = `e2e-measures-${Date.now()}`;
const nextYear = `${new Date().getFullYear() + 1}-06-15`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

async function seedRisk(organizationId: string, hazardDescription: string, critical: boolean) {
  const n = critical ? 5 : 3;
  return e2eDb.risk.create({
    data: {
      organizationId,
      hazardDescription,
      riskLevel: critical ? "CRITICAL" : "MEDIUM",
      grossFrequency: n, grossGravity: n, grossMastery: 1, grossRisk: n * n,
      residualFrequency: n, residualGravity: n, residualMastery: 1, residualRisk: n * n,
    },
  });
}

test("une mesure passe par les trois états, et un lot « Fait » refuse le risque critique", async ({ page }) => {
  test.setTimeout(90_000);
  await registerAndEnrollAdminViaUI(page, suffix);
  const org = await e2eDb.organization.findFirstOrThrow({ where: { name: `E2E Org ${suffix}` } });
  const risk = await seedRisk(org.id, `Chute ${suffix}`, false);
  const critical = await seedRisk(org.id, `Explosion ${suffix}`, true);

  // ── Ajout : « À examiner », aucun choix présélectionné ──
  await page.goto(`/risks/${risk.id}`);
  await page.getByLabel("Nouvelle mesure").fill("Poser un garde-corps");
  await page.getByRole("button", { name: "Ajouter la mesure" }).click();
  const row = page.getByRole("article", { name: "Poser un garde-corps" });
  const status = row.getByTestId("measure-status");
  await expect(status).toHaveText("À examiner");
  for (const name of ["Fait", "À faire", "Non applicable"]) {
    await expect(row.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "false");
  }
  const review = page.getByRole("group", { name: "Avancement de la revue" });
  const mastery = page.getByRole("group", { name: "Maîtrise effective" });
  await expect(review).toContainText("0 / 1");

  // ── Non applicable : justification puis date obligatoires ──
  await row.getByRole("button", { name: "Non applicable", exact: true }).click();
  const saveNa = row.getByRole("button", { name: "Enregistrer « Non applicable »" });
  await saveNa.click();
  await expect(row.getByRole("alert")).toContainText("justification est obligatoire");
  await row.getByLabel("Justification de la non-applicabilité *").fill("Aucun travail en hauteur");
  await saveNa.click();
  await expect(row.getByRole("alert")).toContainText("date de réexamen est obligatoire");
  await expect(status).toHaveText("À examiner");
  await row.getByLabel("Date de réexamen *").fill(nextYear);
  await saveNa.click();
  await expect(status).toHaveText("Non applicable");

  // ── À faire : action créée, affectation manquante signalée puis levée ──
  await row.getByRole("button", { name: "À faire", exact: true }).click();
  await row.getByLabel("Nature de l'échéance").selectOption("MANDATORY");
  await row.getByRole("button", { name: "Enregistrer « À faire »" }).click();
  await expect(row.getByRole("alert")).toContainText("date imposée exige une échéance");
  await expect(status).toHaveText("Non applicable");
  await row.getByLabel("Échéance", { exact: true }).fill(nextYear);
  await row.getByLabel("Critère de réussite").fill("Garde-corps contrôlé");
  await row.getByRole("button", { name: "Enregistrer « À faire »" }).click();
  await expect(status).toHaveText("À faire");
  await expect(row.getByText("Affectation manquante")).toBeVisible();
  await row.getByLabel("Pilote").selectOption({ index: 1 });
  await expect(row.getByText("Affectation manquante")).toHaveCount(0);

  // ── Fait : justificatif obligatoire, « à vérifier », puis efficacité ──
  await row.getByRole("button", { name: "Fait", exact: true }).click();
  const saveDone = row.getByRole("button", { name: "Enregistrer « Fait »" });
  await saveDone.click();
  await expect(row.getByRole("alert")).toContainText("justificatif de réalisation est obligatoire");
  await expect(status).toHaveText("À faire");
  await row.getByLabel("Justificatif de réalisation *").fill("PV de réception");
  await row.getByLabel("Une vérification reste nécessaire").check();
  await saveDone.click();
  await expect(status).toHaveText("Réalisé, à vérifier");
  await expect(review).toContainText("1 / 1");
  await expect(mastery).toContainText("0 / 1");
  await row.getByLabel("Efficacité vérifiée").check();
  await expect(status).toHaveText("Fait, efficacité vérifiée");
  await expect(mastery).toContainText("1 / 1");

  // ── Sauvegarde immédiate et reprise après rechargement ──
  await row.getByLabel("Commentaire").fill("Vu sur site");
  await row.getByLabel("Commentaire").blur();
  await expect(row.getByRole("status")).toContainText("Enregistré");
  await row.getByLabel("Photo (adresse web)").fill("https://example.test/photo.jpg");
  await row.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(row.getByRole("link", { name: /photo\.jpg/ })).toBeVisible();
  await page.reload();
  await expect(status).toHaveText("Fait, efficacité vérifiée");
  await expect(row.getByLabel("Commentaire")).toHaveValue("Vu sur site");
  const plan = await e2eDb.actionPlan.findFirstOrThrow({ where: { riskId: risk.id } });
  expect(plan).toMatchObject({ dueDateType: "MANDATORY", successCriteria: "Garde-corps contrôlé" });
  expect(plan.ownerId).not.toBeNull();

  // ── Annulation tracée ──
  await row.getByRole("button", { name: "Annuler la décision (à réexaminer)" }).click();
  await expect(status).toHaveText("À examiner");

  // ── Risque critique sans mesure : signalé en tête, dossier incomplet ──
  await page.goto("/risks/measures");
  await expect(page.getByRole("region", { name: "Risques sans mesure" })).toContainText(`Explosion ${suffix}`);
  const criticalMeasure = await e2eDb.riskMeasure.create({
    data: { riskId: critical.id, organizationId: org.id, description: "Ventiler la zone ATEX" },
  });

  // ── Traitement groupé : le risque critique est refusé, l'autre traité ──
  await page.reload();
  await expect(page.locator("tbody tr").first()).toContainText("Ventiler la zone ATEX");
  await page.getByLabel("Tout sélectionner").check();
  await page.getByLabel("État à appliquer").selectOption("DONE");
  await expect(page.getByText("1 mesure(s) sur risque critique seront refusées")).toBeVisible();
  await page.getByLabel("Justificatif commun *").fill("Contrôle annuel");
  await page.getByRole("button", { name: "Aperçu", exact: true }).click();
  const preview = page.getByRole("region", { name: "Aperçu du traitement groupé" });
  await expect(preview.getByRole("alert")).toContainText("Ventiler la zone ATEX — Risque critique");
  await expect(preview).toContainText("1 mesure(s) seront modifiées");
  expect((await e2eDb.riskMeasure.findFirstOrThrow({ where: { riskId: risk.id } })).reviewStatus).toBe("TO_REVIEW");

  await preview.getByRole("button", { name: "Confirmer pour 1 mesure(s)" }).click();
  await expect(page.getByText("1 mesure(s) mise(s) à jour.")).toBeVisible();
  expect((await e2eDb.riskMeasure.findFirstOrThrow({ where: { riskId: risk.id } })).reviewStatus).toBe("DONE");
  expect((await e2eDb.riskMeasure.findUniqueOrThrow({ where: { id: criticalMeasure.id } })).reviewStatus).toBe("TO_REVIEW");

  // ── Filtre par état ──
  await page.getByRole("link", { name: "Fait", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Poser un garde-corps");
});
