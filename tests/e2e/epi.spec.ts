import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// La fiche /epi/[id] avait un bouton "Modifier" qui ne faisait qu'un
// alert("Modification bientôt disponible"), alors que PATCH /api/epi/[id]
// fonctionnait déjà pleinement côté serveur — seule l'UI manquait. Les
// lignes de /epi n'avaient par ailleurs aucun lien vers cette fiche.

const suffix = `e2e-epi-${Date.now()}`;
const suffix2 = `e2e-epi-verif-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
  await cleanupOrgByName(`E2E Org ${suffix2}`);
});

test("un EPI peut être ouvert depuis la liste puis modifié", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/epi/new");
  await page.getByPlaceholder(/Casque de chantier/).fill(`Casque E2E ${suffix}`);
  await page.locator('select[name="category"]').selectOption("Protection de la tête (casque)");
  await page.getByRole("button", { name: "Enregistrer l'EPI" }).click();
  await expect(page).toHaveURL("/epi");

  await page.getByRole("link", { name: `Casque E2E ${suffix}` }).click();
  await expect(page.getByRole("heading", { name: `Casque E2E ${suffix}` })).toBeVisible();

  await page.getByRole("button", { name: "Modifier" }).click();
  await page.locator('input[type="number"]').fill("7");
  await page.getByRole("button", { name: "Enregistrer" }).click();

  await expect(page.getByRole("button", { name: "Modifier" })).toBeVisible(); // retour en mode lecture
  await expect(page.locator("dd", { hasText: "7" })).toBeVisible();
});

test("une vérification périodique peut être ouverte depuis la liste puis modifiée", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix2);

  await page.goto("/epi/verification/new");
  await page.getByPlaceholder(/Contrôle extincteurs/).fill(`Contrôle E2E ${suffix2}`);
  await page.getByPlaceholder(/Extincteurs CO2/).fill("Extincteurs bâtiment E2E");
  await page.locator('select[name="frequency"]').selectOption("Annuelle");
  await page.getByRole("button", { name: "Planifier la vérification" }).click();
  await expect(page).toHaveURL("/epi");

  await page.getByRole("link", { name: `Contrôle E2E ${suffix2}` }).click();
  await expect(page.getByRole("heading", { name: `Contrôle E2E ${suffix2}` })).toBeVisible();

  await page.getByRole("button", { name: "Modifier" }).click();
  await page.locator("select").nth(1).selectOption("DONE"); // Fréquence, puis Statut
  await page.getByRole("button", { name: "Enregistrer" }).click();

  await expect(page.getByText("DONE")).toBeVisible();
});
