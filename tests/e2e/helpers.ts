import type { Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

// Client Prisma dédié aux tests E2E : les specs tournent dans le processus
// de test de Playwright, pas dans l'application Next.js, donc l'alias de
// chemin "@/lib/db" n'est pas résolu ici.
export const e2eDb = new PrismaClient();

export interface RegisteredAccount {
  email: string;
  password: string;
  orgName: string;
}

/**
 * Inscrit un nouveau compte (administrateur de sa propre organisation) en
 * passant par le vrai formulaire multi-étapes de /register, puis attend la
 * redirection vers /login.
 */
export async function registerViaUI(page: Page, suffix: string): Promise<RegisteredAccount> {
  const account: RegisteredAccount = {
    email: `e2e-${suffix}@preuvia.test`,
    password: "TestPass123",
    orgName: `E2E Org ${suffix}`,
  };

  await page.goto("/register");
  // getByPlaceholder fait une recherche de sous-chaîne insensible à la casse
  // par défaut : "Jean" matcherait aussi le placeholder de l'email
  // ("jean.dupont@entreprise.fr") sans `exact: true`.
  await page.getByPlaceholder("Jean", { exact: true }).fill("Test");
  await page.getByPlaceholder("Dupont", { exact: true }).fill("E2E");
  await page.getByPlaceholder("jean.dupont@entreprise.fr").fill(account.email);
  await page.getByPlaceholder("8+ caractères").fill(account.password);
  await page.getByRole("button", { name: "Continuer" }).click();

  await page.getByPlaceholder("Mon Entreprise SAS").fill(account.orgName);
  const selects = page.locator("select");
  await selects.nth(0).selectOption("BTP");
  await selects.nth(1).selectOption("10-49");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await page.waitForURL("**/login", { timeout: 10_000 });
  return account;
}

export async function loginViaUI(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/dashboard", { timeout: 10_000 });
}

/**
 * Connexion d'un utilisateur invité : la première connexion avec le mot de
 * passe temporaire est redirigée par le middleware vers /change-password
 * (mustChangePassword=true). Ce helper franchit cette étape obligatoire et
 * revient avec une session normale sur /dashboard.
 */
export async function loginAndChangePasswordViaUI(
  page: Page,
  email: string,
  temporaryPassword: string,
  newPassword: string
): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(temporaryPassword);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/change-password", { timeout: 10_000 });

  // Les <label> de /change-password ne portent pas de `htmlFor` (pas
  // d'association accessible) : getByLabel ne les résout pas. On cible donc
  // les champs par leur attribut `autocomplete`, qui est unique pour le mot
  // de passe actuel et partagé (ordre : nouveau, puis confirmation) pour les
  // deux autres.
  await page.locator('input[autocomplete="current-password"]').fill(temporaryPassword);
  const newPasswordInputs = page.locator('input[autocomplete="new-password"]');
  await newPasswordInputs.nth(0).fill(newPassword);
  await newPasswordInputs.nth(1).fill(newPassword);
  await page.getByRole("button", { name: "Définir mon mot de passe" }).click();

  await page.waitForURL("**/login", { timeout: 10_000 });
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(newPassword);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/dashboard", { timeout: 10_000 });
}

export async function cleanupOrgByName(orgNamePrefix: string): Promise<void> {
  const orgs = await e2eDb.organization.findMany({ where: { name: { startsWith: orgNamePrefix } } });
  for (const org of orgs) {
    await e2eDb.auditLog.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.workerSkill.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.jobRequirement.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.skill.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.subscription.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.user.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.organization.delete({ where: { id: org.id } });
  }
}
