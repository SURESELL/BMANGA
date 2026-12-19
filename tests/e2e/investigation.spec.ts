import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName, reloadUntilVisible } from "./helpers";

// PRE-F03 du gap-matrix : une enquête formelle (`Investigation`), avec son
// propre cycle de vie (OPEN → IN_PROGRESS → COMPLETED → CLOSED), au lieu du
// simple champ texte "causes racines" sur Incident. Couvre en navigateur
// réel l'ouverture d'une enquête depuis /incidents/[id], le refus de la
// terminer sans causes racines ni conclusions, sa progression jusqu'à la
// clôture, et le refus d'en ouvrir une seconde tant que la première est
// active.

const suffix = `e2e-investigation-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une enquête formelle s'ouvre, refuse de se terminer sans conclusions, puis se clôture ; une seconde ne peut pas s'ouvrir tant que la première est active", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  const created = await page.request.post("/api/incidents", {
    data: {
      title: `Chute E2E ${suffix}`,
      description: "Chute depuis une échelle lors d'une opération de maintenance.",
      type: "ACCIDENT",
      severity: "SERIOUS",
      occurredAt: new Date().toISOString(),
    },
  });
  expect(created.ok()).toBe(true);
  const incident = await created.json();

  await page.goto(`/incidents/${incident.id}`);
  await expect(page.getByText("Enquête formelle")).toBeVisible();

  await page.getByRole("button", { name: "+ Ouvrir une enquête" }).click();
  await page.locator("select").nth(0).selectOption("FIVE_WHYS");
  await page.getByRole("button", { name: "Créer l'enquête" }).click();
  await expect(page.getByText("Ouverte")).toBeVisible();

  // L'incident, déclaré, bascule automatiquement en investigation dès
  // qu'une enquête est ouverte.
  await reloadUntilVisible(page, "En investigation");

  // Impossible de démarrer l'investigation sans que le statut n'existe déjà
  // (OPEN → IN_PROGRESS ne nécessite pas de conclusions), mais impossible de
  // la marquer terminée sans causes racines ni conclusions renseignées.
  await page.getByRole("button", { name: "Démarrer l'investigation" }).click();
  await expect(page.getByText("En cours")).toBeVisible();

  await page.getByRole("button", { name: "Marquer terminée" }).click();
  await expect(page.getByText(/causes racines et les conclusions doivent être renseignées/)).toBeVisible();

  await page.locator("textarea").nth(0).fill("Échelle non vérifiée avant usage.");
  await page.locator("textarea").nth(1).fill("Absence de procédure de contrôle avant utilisation d'une échelle.");
  await page.getByRole("button", { name: "Marquer terminée" }).click();
  await expect(page.getByText("Terminée")).toBeVisible();

  await page.getByRole("button", { name: "Clôturer" }).click();
  await expect(page.getByText("Clôturée").first()).toBeVisible();
  await expect(page.getByText("Échelle non vérifiée avant usage.")).toBeVisible();

  // Une fois clôturée, une nouvelle enquête peut être ouverte sur le même
  // incident.
  await expect(page.getByRole("button", { name: "+ Ouvrir une enquête" })).toBeVisible();

  // Vérification API directe : tant qu'une enquête est active, une seconde
  // ne peut pas être créée en contournant l'UI (409), même par un appel
  // direct.
  const second = await page.request.post(`/api/incidents/${incident.id}/investigations`, {
    data: { method: "OTHER" },
  });
  expect(second.ok()).toBe(true); // la première est désormais CLOSED : celle-ci doit réussir.

  const third = await page.request.post(`/api/incidents/${incident.id}/investigations`, {
    data: { method: "OTHER" },
  });
  expect(third.status()).toBe(409);
});
