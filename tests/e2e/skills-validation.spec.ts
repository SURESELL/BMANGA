import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, captureActivationToken, loginViaUI, cleanupOrgByName } from "./helpers";

// Couvre en navigateur réel le workflow métier le plus sensible du module
// Compétences (PRE-F09) : une habilitation déclarée par Alice ne peut être
// validée que par quelqu'un d'autre — jamais par elle-même, même si elle a
// les droits suffisants pour le faire techniquement.

const suffix = `e2e-skills-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une habilitation ne peut pas être auto-validée par son déclarant", async ({ browser }) => {
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();

  await registerAndEnrollAdminViaUI(pageA, suffix);

  // 1. Alice crée une compétence nécessitant un validateur distinct.
  await pageA.goto("/skills/new");
  await pageA.locator('input[name="name"]').fill("CACES R486 Catégorie B E2E");
  await pageA.locator('input[name="category"]').fill("CACES");
  await pageA.locator("#requiresValidator").check();
  await pageA.getByRole("button", { name: "Créer la compétence" }).click();
  await pageA.waitForURL("**/skills");
  await expect(pageA.getByText("CACES R486 Catégorie B E2E")).toBeVisible();

  // 2. Alice invite Bob (Responsable site) depuis Paramètres > Utilisateurs.
  await pageA.goto("/settings/users");
  await pageA.getByRole("button", { name: "Inviter" }).click();
  const bobEmail = `e2e-bob-${suffix}@preuvia.test`;
  await pageA.locator('input[name="name"]').fill("Bob Validateur");
  await pageA.locator('input[name="email"]').fill(bobEmail);
  await pageA.locator('select[name="role"]').selectOption("SITE_MANAGER");
  await pageA.getByRole("button", { name: "Préparer les accès" }).click();
  await pageA.getByRole("button", { name: "Confirmer et envoyer" }).click();
  await expect(pageA.getByText(`Compte créé pour ${bobEmail}`)).toBeVisible();

  // 3. Alice s'attribue la compétence à elle-même (elle sera la déclarante).
  await pageA.goto("/skills/assign/new");
  await pageA.locator('select[name="userId"]').selectOption({ label: "Test E2E" });
  await pageA.locator('select[name="skillId"]').selectOption({ label: "CACES R486 Catégorie B E2E" });
  await pageA.getByRole("button", { name: "Attribuer" }).click();
  await pageA.waitForURL("**/skills");

  await expect(pageA.getByText("En attente").first()).toBeVisible();

  // 4. Alice tente de se valider elle-même : le bouton Valider doit être désactivé.
  const validateButtonSelf = pageA.getByRole("button", { name: "Valider" });
  await expect(validateButtonSelf).toBeDisabled();

  // 5. Bob active son compte via le lien à usage unique (plus de mot de
  //    passe temporaire — §2), se connecte, va sur la page Compétences, et
  //    valide l'habilitation déclarée par Alice.
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  const bobToken = await captureActivationToken(bobEmail);
  const bobPassword = "BobNewPass123";
  await pageB.goto(`/activate?token=${bobToken}`);
  const bobPasswordInputs = pageB.locator('input[autocomplete="new-password"]');
  await bobPasswordInputs.nth(0).fill(bobPassword);
  await bobPasswordInputs.nth(1).fill(bobPassword);
  await pageB.getByRole("button", { name: "Activer mon compte" }).click();
  await expect(pageB.getByText("Compte activé")).toBeVisible();
  await pageB.waitForURL("**/login", { timeout: 10_000 });
  await loginViaUI(pageB, bobEmail, bobPassword);
  await pageB.waitForURL("**/dashboard", { timeout: 10_000 });

  await pageB.goto("/skills");
  const validateButtonOther = pageB.getByRole("button", { name: "Valider" });
  await expect(validateButtonOther).toBeEnabled();
  await validateButtonOther.click();
  await expect(pageB.getByText("Validée").first()).toBeVisible();

  await contextA.close();
  await contextB.close();
});
