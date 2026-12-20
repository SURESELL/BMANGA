import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// PRE-F12 Chemical — risques chimiques et FDS. Couvre en navigateur réel :
// création d'un produit, dépôt d'une FDS (versionnée), ajout d'une
// évaluation d'exposition, et le verrou de passage au statut SUBSTITUTED
// tant qu'aucune revue de substitution n'a conclu à une substitution
// effective (voir lib/chemical.ts: canMarkProductSubstituted).

const suffix = `e2e-chemical-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un produit chimique se crée, reçoit une FDS puis une évaluation, et ne peut être marqué substitué qu'après une revue concluante", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/chemical");
  await expect(page.getByText("Aucun produit chimique enregistré")).toBeVisible();

  await page.getByRole("link", { name: "Ajouter un produit" }).click();
  await page.getByPlaceholder("Ex: Acide chlorhydrique 10%").fill(`Toluène ${suffix}`);
  await page.getByPlaceholder("Ex: 7647-01-0").fill("108-88-3");
  await page.getByRole("button", { name: "Enregistrer le produit" }).click();

  await expect(page).toHaveURL(/\/chemical$/);
  await page.getByText(`Toluène ${suffix}`).click();

  await expect(page.getByRole("heading", { name: `Toluène ${suffix}` })).toBeVisible();
  await expect(page.getByText("En usage")).toBeVisible();

  // Dépôt de la FDS v1
  await page.getByPlaceholder("https://...").fill("https://example.test/fds-toluene-v1.pdf");
  await page.getByRole("button", { name: "Déposer la version 1" }).click();
  await expect(page.getByText("En vigueur")).toBeVisible();

  // Dépôt d'une v2 : la v1 doit passer en "Remplacée"
  await page.getByPlaceholder("https://...").fill("https://example.test/fds-toluene-v2.pdf");
  await page.getByRole("button", { name: "Déposer la version 2" }).click();
  await expect(page.getByText("Remplacée")).toBeVisible();

  // Évaluation d'exposition
  await page.locator("textarea").first().fill("Ventilation renforcée du local de stockage.");
  await page.getByRole("button", { name: "Ajouter l'évaluation" }).click();
  await expect(page.getByText("Ventilation renforcée du local de stockage.")).toBeVisible();

  // Tant qu'aucune revue n'a conclu à SUBSTITUTED, le bouton reste désactivé
  await expect(page.getByRole("button", { name: "Marquer substitué" })).toBeDisabled();

  // Revue concluant à une substitution planifiée : toujours insuffisant
  await page.locator("select").filter({ hasText: "Substitution impossible" }).selectOption("PLANNED");
  await page.getByRole("button", { name: "Ajouter la revue" }).click();
  await expect(page.locator("span", { hasText: "Substitution planifiée" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Marquer substitué" })).toBeDisabled();

  // Revue concluant effectivement à une substitution : débloque l'action
  await page.locator("select").filter({ hasText: "Substitution impossible" }).selectOption("SUBSTITUTED");
  await page.getByRole("button", { name: "Ajouter la revue" }).click();
  await expect(page.locator("span", { hasText: "Substitué" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Marquer substitué" })).toBeEnabled();

  await page.getByRole("button", { name: "Marquer substitué" }).click();
  await expect(page.locator("span", { hasText: "Substitué" }).first()).toBeVisible();

  // Un produit substitué est définitif : aucune action de changement de
  // statut n'est plus proposée.
  await expect(page.getByRole("button", { name: "Marquer substitué" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retirer le produit" })).toHaveCount(0);
});
