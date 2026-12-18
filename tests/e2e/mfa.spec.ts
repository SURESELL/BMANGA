import { test, expect } from "@playwright/test";
import { registerViaUI, loginViaUI, completeMfaEnrollmentViaUI, logoutViaUI, totpCodeFor, cleanupOrgByName } from "./helpers";

// Vérifie en navigateur réel le socle MFA (CORE-13 du CDC PREUVIA 360) :
// l'application forcée pour les comptes ORG_ADMIN, l'enrôlement réel via
// une application d'authentification (code TOTP recalculé côté test à
// partir du secret affiché, jamais simulé), l'usage unique des codes de
// secours, et le fait que désactiver la MFA ne crée pas d'échappatoire à
// l'obligation pour un rôle administrateur.

const suffix = `e2e-mfa-${Date.now()}`;
const DISPLAY_NAME = "Test E2E"; // nom fixé par registerViaUI

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("la MFA est obligatoire pour un compte ORG_ADMIN, avec codes de secours à usage unique", async ({ page }) => {
  const account = await registerViaUI(page, suffix);

  // 1. Premier login : mot de passe correct, mais pas de redirection vers
  //    /dashboard — le middleware force /settings/security (CORE-13).
  await loginViaUI(page, account.email, account.password);
  await expect(page).toHaveURL(/\/settings\/security/);

  // 2. Tenter d'accéder directement à une autre page du tableau de bord
  //    doit aussi rester bloqué tant que la MFA n'est pas activée.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/settings\/security/);

  // 3. Enrôlement réel : code TOTP recalculé depuis le secret affiché (comme
  //    le ferait une vraie application d'authentification), confirmation,
  //    récupération des codes de secours, puis reconnexion complète imposée
  //    par l'application.
  const { secret, backupCodes } = await completeMfaEnrollmentViaUI(page, account.email, account.password);
  expect(backupCodes.length).toBeGreaterThanOrEqual(8);
  await expect(page).toHaveURL(/\/dashboard/);

  // 4. Une fois activée, l'accès direct au tableau de bord n'est plus bloqué.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard/);

  // 5. Déconnexion puis reconnexion avec un code de secours (perte de
  //    l'application d'authentification) plutôt qu'un code TOTP.
  await logoutViaUI(page, DISPLAY_NAME);
  const unusedBackupCode = backupCodes[0];
  await loginViaUI(page, account.email, account.password, unusedBackupCode);
  await expect(page).toHaveURL(/\/dashboard/);

  // 6. Ce même code de secours, réutilisé, doit être refusé (usage unique).
  await logoutViaUI(page, DISPLAY_NAME);
  await page.getByPlaceholder("nom@entreprise.fr").fill(account.email);
  await page.getByPlaceholder("••••••••").fill(account.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  const totpInput = page.getByPlaceholder("000000");
  await totpInput.waitFor({ state: "visible", timeout: 5_000 });
  await totpInput.fill(unusedBackupCode);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Code de vérification incorrect.")).toBeVisible({ timeout: 10_000 });

  // 7. Un vrai code TOTP, lui, reste valide à chaque connexion.
  await page.goto("/login");
  await loginViaUI(page, account.email, account.password, totpCodeFor(secret));
  await expect(page).toHaveURL(/\/dashboard/);

  // 8. Désactiver la MFA ne doit pas laisser un compte ORG_ADMIN sans MFA :
  //    la prochaine connexion est de nouveau forcée vers l'enrôlement.
  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Désactiver" }).click();
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('input[name="code"]').fill(totpCodeFor(secret));
  await page.getByRole("button", { name: "Désactiver la MFA" }).click();
  await expect(page.getByText("Désactivée")).toBeVisible({ timeout: 10_000 });

  await logoutViaUI(page, DISPLAY_NAME);
  await loginViaUI(page, account.email, account.password);
  await expect(page).toHaveURL(/\/settings\/security/);
});
