import { test, expect } from "@playwright/test";
import { registerViaUI, loginViaUI, cleanupOrgByName } from "./helpers";

// Vérifie que le cœur du produit (DUERP) reste accessible sans erreur
// serveur après une connexion réelle — régression la plus coûteuse possible
// si elle passait inaperçue.

const suffix = `e2e-duerp-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("le DUERP et les pages HSE principales se chargent sans erreur après connexion", async ({ page }) => {
  const account = await registerViaUI(page, suffix);
  await loginViaUI(page, account.email, account.password);

  for (const path of ["/duerp", "/risks", "/action-plans", "/incidents", "/analytics"]) {
    const response = await page.goto(path);
    expect(response?.status(), `${path} ne doit pas répondre en erreur`).toBeLessThan(400);
    await expect(page.locator("text=/erreur|Error|500|404/i")).toHaveCount(0);
  }
});
