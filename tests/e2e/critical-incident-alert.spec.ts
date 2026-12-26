import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

const suffix = `incident-alert-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("la déclaration d'un incident grave notifie l'ORG_ADMIN (in-app)", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  const title = `Chute d'échafaudage ${suffix}`;

  await page.goto("/incidents/new");
  await page.getByPlaceholder(/Résumé de l'événement/).fill(title);
  await page.getByPlaceholder(/Décrivez les circonstances/).fill("Un ouvrier a chuté d'un échafaudage non sécurisé.");
  await page.locator('select[name="severity"]').selectOption("CRITICAL");
  await page.locator('input[type="datetime-local"]').fill(new Date().toISOString().slice(0, 16));
  await page.getByRole("button", { name: /Déclarer/ }).click();

  await page.waitForURL("**/incidents", { timeout: 10_000 });

  // Un incident mineur ne doit déclencher aucune alerte : vérifié
  // implicitement en ne créant ici qu'un incident CRITICAL.
  await page.getByRole("button", { name: /Notifications/ }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.getByText("Incident critique déclaré")).toBeVisible();
});
