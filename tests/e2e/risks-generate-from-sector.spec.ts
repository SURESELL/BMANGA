import { test, expect } from "@playwright/test";
import { e2eDb, registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Couvre en navigateur réel le nouveau bouton "Générer les risques
// standards de mon secteur" (/risks, POST /api/risks/generate-from-sector)
// et son badge "Suggestion" — jamais testé ailleurs qu'en intégration
// jusqu'ici (tests/integration/risks-generate-from-sector.test.ts).

const suffix = `e2e-gensector-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un administrateur génère les risques standards de son secteur depuis /risks", async ({ page }) => {
  const account = await registerAndEnrollAdminViaUI(page, suffix);
  const org = await e2eDb.organization.findFirstOrThrow({ where: { name: account.orgName } });
  await e2eDb.organization.update({ where: { id: org.id }, data: { sector: "Bureaux / Tertiaire" } });

  await page.goto("/risks");
  const generateButton = page.getByRole("button", { name: /Générer les risques standards/ });
  await expect(generateButton).toBeVisible();
  await generateButton.click();

  await expect(page.getByText("Suggestion").first()).toBeVisible({ timeout: 15_000 });

  const createdCount = await e2eDb.risk.count({ where: { organizationId: org.id, templateKey: "BUREAUX" } });
  expect(createdCount).toBeGreaterThan(0);

  // Idempotence visible à l'écran : après rechargement, le bouton de
  // génération a disparu (déjà généré pour cette organisation).
  await page.reload();
  await expect(page.getByRole("button", { name: /Générer les risques standards/ })).toHaveCount(0);
});
