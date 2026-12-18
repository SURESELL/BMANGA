import { test, expect } from "@playwright/test";
import { registerViaUI, loginViaUI, cleanupOrgByName } from "./helpers";

// Parcours critique (CORE-40 du CDC PREUVIA 360) : inscription, connexion,
// et rejet d'un mauvais mot de passe, dans un vrai navigateur contre
// l'application buildée.

const suffix = `e2e-auth-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName("E2E Org e2e-auth-");
});

test("un nouveau compte peut s'inscrire puis se connecter et voir le tableau de bord", async ({ page }) => {
  const account = await registerViaUI(page, suffix);
  await loginViaUI(page, account.email, account.password);

  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText("Administrateur").first()).toBeVisible();
});

test("un mauvais mot de passe est refusé sans connexion", async ({ page }) => {
  const account = await registerViaUI(page, `${suffix}-badpw`);

  await page.goto("/login");
  await page.getByPlaceholder("nom@entreprise.fr").fill(account.email);
  await page.getByPlaceholder("••••••••").fill("WrongPassword999");
  await page.getByRole("button", { name: "Se connecter" }).click();

  await expect(page).not.toHaveURL(/\/dashboard/);
  await expect(page.getByText(/incorrect|invalide|erreur/i).first()).toBeVisible({ timeout: 10_000 });
});
