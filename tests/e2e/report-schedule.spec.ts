import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// PRE-F17 du CDC PREUVIA 360, dernier manque identifié sur le module
// Analytics : envoi périodique automatisé des tableaux de bord
// ("report_schedule"). Couvre en navigateur réel la configuration du
// calendrier depuis /analytics, sa persistance, et la protection par
// CRON_SECRET de la tâche planifiée qui effectue l'envoi réel.

const suffix = `e2e-report-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un administrateur configure l'envoi mensuel depuis /analytics, et la tâche planifiée refuse tout appel sans CRON_SECRET valide", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/analytics");
  await expect(page.getByText("Envoi mensuel automatique")).toBeVisible();

  const recipientEmail = `qhse-${suffix}@preuvia.test`;
  await page.locator('input[name="newRecipientEmail"]').fill(recipientEmail);
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText(recipientEmail)).toBeVisible();

  await page.getByLabel("Activer l'envoi mensuel").check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Préférences enregistrées.")).toBeVisible();

  // Persistance réelle : rechargement complet de la page, pas seulement
  // l'état React local.
  await page.reload();
  await expect(page.getByText(recipientEmail)).toBeVisible();
  await expect(page.getByLabel("Activer l'envoi mensuel")).toBeChecked();

  const mySchedule = await page.request.get("/api/analytics/report-schedule").then((r) => r.json());
  const myOrgId: string = mySchedule.organizationId;
  expect(myOrgId).toBeTruthy();

  // La tâche planifiée (app/api/cron/analytics-reports) ne doit jamais
  // s'exécuter sans le secret attendu — ni sans en-tête, ni avec un secret
  // incorrect — même si l'appelant est par ailleurs authentifié dans le
  // navigateur.
  const noAuth = await page.request.get("/api/cron/analytics-reports");
  expect(noAuth.status()).toBe(401);

  const wrongAuth = await page.request.get("/api/cron/analytics-reports", {
    headers: { Authorization: "Bearer ceci-nest-pas-le-bon-secret" },
  });
  expect(wrongAuth.status()).toBe(401);

  const cronSecret = process.env.CRON_SECRET;
  expect(cronSecret, "CRON_SECRET doit être défini dans .env.local pour ce test").toBeTruthy();

  const validAuth = await page.request.get("/api/cron/analytics-reports", {
    headers: { Authorization: `Bearer ${cronSecret}` },
  });
  expect(validAuth.status()).toBe(200);
  const body = await validAuth.json();
  const mine = body.results.find((r: { organizationId: string }) => r.organizationId === myOrgId);
  expect(mine).toBeTruthy();
  expect(mine.recipients).toBe(1);
  expect(mine.skipped).toBeUndefined();
  expect(mine.sent + mine.simulated).toBe(1);
  expect(mine.failed).toBe(0);

  // Idempotence : un second passage de la tâche le même jour ne renvoie
  // pas deux fois le même rapport pour cette organisation.
  const secondRun = await page.request.get("/api/cron/analytics-reports", {
    headers: { Authorization: `Bearer ${cronSecret}` },
  });
  const secondBody = await secondRun.json();
  const mineAgain = secondBody.results.find((r: { organizationId: string }) => r.organizationId === myOrgId);
  expect(mineAgain?.skipped).toBe("already-sent-this-period");
});
