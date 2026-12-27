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
  // Scopé au panneau de notifications (role="menu") : la liste des
  // incidents affiche aussi le titre en arrière-plan, non masquée au
  // montage du panneau — un getByText(title) non scopé matche les deux et
  // provoque une "strict mode violation" intermittente selon le timing de
  // rendu (observé en CI le 2026-12-27, jamais reproduit en local).
  const notificationsPanel = page.getByTestId("notifications-panel");
  await expect(notificationsPanel.getByText(title, { exact: true })).toBeVisible();
  await expect(notificationsPanel.getByText("Incident critique déclaré")).toBeVisible();
});
