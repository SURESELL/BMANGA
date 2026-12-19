import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Dernier manque de PRE-F03 (gap-matrix) : une remontée de terrain sans
// incident formel ("je vois, je dis"), avec option d'anonymat, et une
// escalade qui crée réellement un Incident lié. Couvre en navigateur
// réel : soumission anonyme, revue, et escalade vers un vrai incident.

const suffix = `e2e-safetyobs-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une remontée anonyme se soumet, se revoit, puis s'escalade vers un véritable incident lié", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/safety-observations");
  await expect(page.getByText("Aucune remontée pour le moment")).toBeVisible();

  await page.getByRole("link", { name: "Signaler" }).click();
  await page.locator("textarea").fill(`Sol glissant près du quai ${suffix}`);
  await page.locator("select").selectOption("UNSAFE_CONDITION");
  await page.getByText("Signaler anonymement").click();
  await page.getByRole("button", { name: "Envoyer le signalement" }).click();

  await expect(page).toHaveURL(/\/safety-observations$/);
  await expect(page.getByText("Anonyme")).toBeVisible();
  await expect(page.getByText("Ouverte")).toBeVisible();

  await page.getByText(`Sol glissant près du quai ${suffix}`).click();
  await expect(page.getByText("Signalé par une personne anonyme")).toBeVisible();

  await page.locator('textarea[name="reviewComment"]').fill("Vérifié sur place, situation confirmée.");
  await page.getByRole("button", { name: "Marquer revue" }).click();
  await expect(page.getByText("Revue")).toBeVisible();

  await page.getByRole("button", { name: "Escalader en incident" }).click();
  await expect(page.getByText("Escaladée").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "voir l'incident" })).toBeVisible();

  // Vérification croisée : l'incident créé par l'escalade existe bien et
  // reprend la catégorie de la remontée dans son titre.
  const incidentLink = page.getByRole("link", { name: "voir l'incident" });
  const href = await incidentLink.getAttribute("href");
  expect(href).toMatch(/^\/incidents\//);
  await incidentLink.click();
  await expect(page.getByText(/Escalade depuis une remontée terrain/).first()).toBeVisible();

  // Une remontée escaladée est définitive : aucune action de traitement
  // n'est plus proposée.
  await page.goBack();
  await expect(page.getByRole("button", { name: "Marquer revue" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Escalader en incident" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Clôturer sans suite" })).toHaveCount(0);
});
