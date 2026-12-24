import { test, expect } from "@playwright/test";
import { registerViaUI, registerAndEnrollAdminViaUI, cleanupOrgByName, e2eDb } from "./helpers";

// Parcours critique (CORE-40 du CDC PREUVIA 360) : inscription, connexion,
// et rejet d'un mauvais mot de passe, dans un vrai navigateur contre
// l'application buildée.

const suffix = `e2e-auth-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName("E2E Org e2e-auth-");
});

test("un nouveau compte peut s'inscrire, se connecter, et complète l'enrôlement MFA obligatoire", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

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

test("un compte désactivé perd l'accès à sa session déjà ouverte, sans attendre l'expiration du jeton", async ({ page }) => {
  // Régression (2026-12-24) : sous stratégie JWT, désactiver un compte
  // (ex. deleteOrganizationUser) ne révoque rien par soi-même tant que le
  // jeton déjà émis n'est pas revérifié contre la base — sans la
  // revérification périodique ajoutée dans lib/auth.ts, ce test échouerait
  // (le compte garderait l'accès jusqu'à l'expiration naturelle du jeton,
  // 30 jours par défaut). PLAYWRIGHT_SKIP_WEBSERVER / webServer.env force
  // SESSION_REVALIDATE_INTERVAL_MS=0 pour ce serveur de test : chaque
  // requête revérifie, rendant le test déterministe.
  const account = await registerAndEnrollAdminViaUI(page, `${suffix}-deactivate`);
  await expect(page).toHaveURL(/\/dashboard/);

  await e2eDb.user.update({
    where: { email: account.email.toLowerCase().trim() },
    data: { isActive: false, deletedAt: new Date() },
  });

  await page.reload();
  await expect(page).not.toHaveURL(/\/dashboard/);
  await expect(page).toHaveURL(/\/login/);
});
