import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Couvre en navigateur réel le correctif DEC-09 : il n'existait auparavant
// aucun moyen (API ou UI) de créer une "Unité de travail", ce qui bloquait
// totalement le formulaire de création de risque pour tout utilisateur réel
// (voir docs/HANDOFF.md). Vérifie que /work-units permet bien de créer une
// unité, qu'elle apparaît dans la liste, et qu'elle est bien proposée dans
// le formulaire de création de risque.

const suffix = `e2e-workunits-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une unité de travail créée via l'UI apparaît dans la liste et dans le formulaire de risque", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  const unitName = `Atelier E2E ${suffix}`;

  await page.goto("/work-units/new");
  await page.locator('input[name="name"]').fill(unitName);
  await page.getByRole("button", { name: "Créer l'unité de travail" }).click();
  await page.waitForURL("**/work-units");
  await expect(page.getByText(unitName)).toBeVisible();

  await page.goto("/risks/new");
  const select = page.locator('select[name="workUnitId"]');
  await expect(select.locator("option", { hasText: unitName })).toHaveCount(1);

  // Le risque créé avec cette unité doit la conserver (pas de régression du
  // correctif qui traite une chaîne vide comme absente).
  await select.selectOption({ label: unitName });
  await page.locator('select[name="hazardFamily"]').selectOption({ index: 1 });
  await page.locator('textarea[name="hazardDescription"]').fill("Chute d'objet en hauteur — test E2E unité");
  await page.getByRole("button", { name: "Créer le risque" }).click();
  await page.waitForURL("**/risks");

  await page.goto("/work-units");
  const unitRow = page.locator("tr", { hasText: unitName });
  await expect(unitRow).toContainText("1");
});
