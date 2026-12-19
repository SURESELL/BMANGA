import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Registre des traitements RGPD (art. 30, CORE-16..21 du gap-matrix) :
// couvre en navigateur réel la création d'un traitement en brouillon, le
// refus de le publier tant que les mentions obligatoires de l'art. 30 ne
// sont pas renseignées, sa publication une fois complet, son archivage
// (définitif), et le refus côté API de réactiver un traitement archivé
// même en contournant l'UI.

const suffix = `e2e-gdpr-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un traitement se crée en brouillon, refuse de se publier tant qu'il est incomplet, se publie une fois complet, puis s'archive définitivement", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/gdpr/register");
  await expect(page.getByText("Aucun traitement enregistré")).toBeVisible();

  await page.getByRole("link", { name: "Nouveau traitement" }).click();
  await page.locator('input[name="name"]').fill(`Gestion de la paie ${suffix}`);
  await page.getByRole("button", { name: "Créer le traitement" }).click();

  await expect(page.getByText("Brouillon")).toBeVisible();

  // Rien d'autre n'est renseigné : la publication doit être refusée avec le
  // message exact de la règle de complétude (art. 30 RGPD).
  await page.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText(/finalité du traitement doit être renseignée/)).toBeVisible();

  await page.locator('textarea[name="purpose"]').fill("Calcul et versement des salaires du personnel.");
  await page.locator('input[name="dataSubjectCategories"]').fill("Salariés");
  await page.locator('input[name="dataCategories"]').fill("identité, coordonnées bancaires");
  await page.locator('input[name="retentionPeriod"]').fill("5 ans après la fin du contrat");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Calcul et versement des salaires du personnel.")).toBeVisible();

  await page.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText("Publié")).toBeVisible();

  await page.getByRole("button", { name: "Archiver" }).click();
  await expect(page.getByText("Archivé")).toBeVisible();

  // Un traitement archivé est définitif : plus aucune action de gestion
  // n'est proposée (ni "Enregistrer", ni "Archiver", ni suppression).
  await expect(page.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archiver" })).toHaveCount(0);

  // Vérification API directe : même en contournant l'UI, réactiver un
  // traitement archivé doit être refusé (409).
  const currentUrl = page.url();
  const activityId = currentUrl.split("/").pop();
  const reactivate = await page.request.patch(`/api/gdpr/processing-activities/${activityId}`, {
    data: { status: "ACTIVE" },
  });
  expect(reactivate.status()).toBe(409);

  await page.goto("/gdpr/register");
  await expect(page.getByText(`Gestion de la paie ${suffix}`)).toBeVisible();
  await expect(page.getByText("Archivé")).toBeVisible();
});
