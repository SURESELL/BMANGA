import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// DEC-11 : le dépôt réel (Vercel Blob) remplace les boutons "Voir"/
// "Télécharger"/"Ajouter un document" jusque-là décoratifs sur /documents.

const suffix = `e2e-documents-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un document peut être créé avec un fichier, consulté et téléchargé", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/documents/new");
  await page.getByPlaceholder(/Procédure de gestion des déchets/).fill(`Procédure E2E ${suffix}`);
  await page.locator('select[name="type"]').selectOption("PROCEDURE");
  await page.locator('input[type="file"]').setInputFiles({
    name: "procedure.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Contenu de la procédure de test"),
  });
  await page.getByRole("button", { name: "Enregistrer le document" }).click();

  await expect(page).toHaveURL("/documents");
  await expect(page.getByText(`Procédure E2E ${suffix}`)).toBeVisible();

  // "Voir" (icône, table) ouvre la fiche, qui propose Voir/Télécharger pour le fichier déposé.
  const row = page.locator("tr", { hasText: `Procédure E2E ${suffix}` });
  await row.getByTitle("Voir").click();

  await expect(page.getByRole("link", { name: "Voir" })).toBeVisible();
  const downloadLink = page.getByRole("link", { name: "Télécharger" });
  await expect(downloadLink).toBeVisible();
  await expect(downloadLink).toHaveAttribute("href", /\/api\/documents\/.+\/file/);
});
