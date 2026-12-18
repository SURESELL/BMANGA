import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Vérifie en navigateur réel le CAPA formel (PRE-F02 du CDC PREUVIA 360) :
// la clôture d'une non-conformité est bloquée tant qu'une revue d'efficacité
// favorable n'a pas été soumise, elle-même impossible tant que les actions
// CAPA ne sont pas toutes terminées.

const suffix = `e2e-capa-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une non-conformité ne peut être clôturée sans revue d'efficacité favorable après les actions CAPA", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  // 1. Déclarer une non-conformité.
  await page.goto("/non-conformities/new");
  await page.getByPlaceholder("Ex: Procédure de nettoyage non respectée").fill("Non-conformité E2E CAPA");
  await page.getByPlaceholder("Décrivez précisément la non-conformité constatée...").fill("Constat détaillé pour le test E2E du CAPA formel.");
  await page.getByRole("button", { name: "Déclarer la NC" }).click();
  await page.waitForURL("**/non-conformities", { timeout: 10_000 });

  await page.getByRole("row", { name: /Non-conformité E2E CAPA/ }).getByRole("link", { name: "Voir" }).click();
  await expect(page).toHaveURL(/\/non-conformities\/[a-z0-9]+/);

  // 2. Clôturer est impossible sans aucune action CAPA ni revue.
  await expect(page.getByRole("button", { name: "Marquer terminée" })).toBeDisabled();

  // 3. Soumettre une revue d'efficacité est refusé sans aucune action CAPA.
  await page.getByRole("button", { name: "Soumettre une revue d'efficacité" }).click();
  await page.getByRole("button", { name: "Soumettre", exact: true }).click();
  await expect(page.getByText(/au moins une action/)).toBeVisible({ timeout: 5_000 });

  // 4. Ajouter une action CAPA, mais la revue reste bloquée tant qu'elle
  //    n'est pas terminée. Le formulaire de revue reste ouvert après
  //    l'échec précédent : on retente directement dessus.
  await page.getByPlaceholder("Décrire l'action...").fill("Reformer l'équipe à la procédure de nettoyage.");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText("Reformer l'équipe à la procédure de nettoyage.")).toBeVisible({ timeout: 5_000 });

  await page.getByRole("button", { name: "Soumettre", exact: true }).click();
  await expect(page.getByText(/doivent être terminées/)).toBeVisible({ timeout: 5_000 });

  // 5. Terminer l'action CAPA, puis une revue défavorable ne débloque pas
  //    la clôture. Le formulaire est toujours ouvert.
  // Note : "Soumettre" ne disparaît qu'une fois la soumission acceptée par le
  // serveur (setShowReviewForm(false) dans le then de la requête), donc
  // attendre sa disparition avant de lire le verdict évite une violation de
  // "strict mode" (qui n'est pas retentée par Playwright, contrairement à un
  // élément introuvable) : tant que le formulaire est ouvert, "Efficace" et
  // "Non efficace" correspondent À LA FOIS aux libellés des deux boutons
  // radio ET, en cas de second avis, à l'ancien verdict encore affiché.
  await page.getByRole("button", { name: "Terminer" }).click();
  await page.getByLabel("Non efficace", { exact: true }).check();
  await page.getByRole("button", { name: "Soumettre", exact: true }).click();
  await expect(page.getByRole("button", { name: "Soumettre", exact: true })).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText("Non efficace", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Marquer terminée" })).toBeDisabled();

  // 6. Une revue favorable débloque enfin la clôture réelle.
  await page.getByRole("button", { name: "Soumettre une revue d'efficacité" }).click();
  await page.getByLabel("Efficace", { exact: true }).check();
  await page.getByRole("button", { name: "Soumettre", exact: true }).click();
  await expect(page.getByRole("button", { name: "Soumettre", exact: true })).toBeHidden({ timeout: 10_000 });
  await expect(page.getByText("Efficace", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Marquer terminée" })).toBeEnabled();

  await page.getByRole("button", { name: "Marquer terminée" }).click();
  await expect(page.getByText("Non-conformité traitée.")).toBeVisible({ timeout: 10_000 });
});
