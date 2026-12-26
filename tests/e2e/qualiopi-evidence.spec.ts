import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName, e2eDb } from "./helpers";

// Même bug que /documents (DEC-11) : la preuve Qualiopi affichait "Upload S3
// bientôt disponible" et jetait le fichier choisi. Vérifie le dépôt réel
// (Vercel Blob, même convention que /documents) et le lien "Voir" qui en
// découle sur la fiche du critère.
//
// QualiopiIndicator n'est peuplé nulle part dans ce dépôt (ni seed, ni UI) —
// voir docs/HANDOFF.md — donc ce test crée son propre indicateur de test
// plutôt que de dépendre de données qui n'existent pas en base de test.

const suffix = `e2e-qualiopi-evidence-${Date.now()}`;
let criterionId: string;
let indicatorId: string;

test.beforeAll(async () => {
  const criterion = await e2eDb.qualiopiCriterion.upsert({
    where: { code: "C1" },
    create: { code: "C1", title: "Les conditions d'information du public sur les prestations proposées", order: 1 },
    update: {},
  });
  criterionId = criterion.id;
  const indicator = await e2eDb.qualiopiIndicator.create({
    data: { criterionId, code: `E2E-${suffix}`, title: `Indicateur E2E ${suffix}` },
  });
  indicatorId = indicator.id;
});

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
  await e2eDb.qualiopiEvidence.deleteMany({ where: { indicatorId } });
  await e2eDb.qualiopiIndicator.delete({ where: { id: indicatorId } });
});

test("une preuve Qualiopi peut être déposée avec un fichier, et consultée depuis la fiche du critère", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto(`/qualiopi/${criterionId}`);
  await page.getByRole("link", { name: "Ajouter une preuve" }).first().click();
  await page.waitForURL(`**/qualiopi/${indicatorId}/evidence/new`);

  await page.locator('input[name="title"]').fill(`Preuve E2E ${suffix}`);
  await page.getByText("Conforme", { exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "preuve.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Contenu de la preuve de test"),
  });
  await page.getByRole("button", { name: "Ajouter la preuve" }).click();

  await expect(page.getByText(`Preuve E2E ${suffix}`)).toBeVisible();
  const viewLink = page.getByRole("link", { name: "Voir" });
  await expect(viewLink).toBeVisible();
  await expect(viewLink).toHaveAttribute("href", /\/api\/qualiopi\/evidence\/.+\/file/);
});
