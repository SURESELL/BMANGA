import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// AIPD (art. 35 RGPD) et consentement versionné — derniers manques sur
// CORE-16..21 une fois le registre des traitements déployé. Couvre en
// navigateur réel : le blocage de la publication tant qu'une AIPD requise
// n'est pas validée, la validation de l'AIPD, puis la publication d'une
// version de consentement, le don et la révocation de consentement, et la
// supersession d'une version par la suivante.

const suffix = `e2e-aipd-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("une AIPD requise bloque la publication jusqu'à sa validation, puis le consentement versionné se publie, se donne, se révoque et se remplace", async ({ page }) => {
  await registerAndEnrollAdminViaUI(page, suffix);

  await page.goto("/gdpr/register");
  await page.getByRole("link", { name: "Nouveau traitement" }).click();
  await page.locator('input[name="name"]').fill(`Badgeuse biométrique ${suffix}`);
  await page.getByRole("button", { name: "Créer le traitement" }).click();
  await expect(page.getByText("Brouillon")).toBeVisible();

  // Round-trip inutile en soi (on sait que le traitement est incomplet),
  // mais il garantit que l'hydratation React du formulaire contrôlé est
  // terminée avant qu'on y tape quoi que ce soit (même précaution que
  // tests/e2e/gdpr-register.spec.ts) : sans elle, un remplissage trop
  // précoce peut être écrasé par l'hydratation qui resynchronise les
  // champs contrôlés sur leur état initial vide.
  await page.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText(/finalité du traitement doit être renseignée/)).toBeVisible();

  await page.locator('textarea[name="purpose"]').fill("Contrôle d'accès par reconnaissance biométrique.");
  await page.locator('input[name="dataSubjectCategories"]').fill("Salariés");
  await page.locator('input[name="dataCategories"]').fill("données biométriques");
  await page.locator('input[name="retentionPeriod"]').fill("Durée du contrat");
  await page.locator('input[name="requiresAipd"]').check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Contrôle d'accès par reconnaissance biométrique.")).toBeVisible();

  // L'AIPD est requise mais n'existe pas encore : la publication doit être
  // refusée avec le message exact de la règle.
  await page.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText(/nécessite une analyse d'impact \(AIPD\)/)).toBeVisible();

  await page.getByRole("link", { name: "Analyse d'impact (AIPD) →" }).click();
  await expect(page.getByText("Aucune analyse d'impact n'a encore été créée")).toBeVisible();
  await page.getByRole("button", { name: "Créer l'AIPD" }).click();
  await expect(page.getByText("Brouillon")).toBeVisible();

  // Tenter de valider sans avoir rempli les sections obligatoires doit être
  // refusé avec le message exact de la règle de complétude.
  await page.getByRole("button", { name: "Valider l'AIPD" }).click();
  await expect(page.getByText(/nécessité et de proportionnalité/)).toBeVisible();

  await page.locator('textarea[name="necessity"]').fill("Nécessaire pour sécuriser l'accès au site sensible.");
  await page.locator('textarea[name="proportionality"]').fill("Aucune alternative moins intrusive disponible.");
  await page.locator('textarea[name="risksDescription"]').fill("Risque de ré-identification en cas de fuite.");
  await page.locator('textarea[name="mitigationMeasures"]').fill("Chiffrement et accès restreint au gabarit biométrique.");
  await page.locator('select[name="residualRisk"]').selectOption("LOW");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Nécessaire pour sécuriser l'accès au site sensible.")).toBeVisible();

  await page.getByRole("button", { name: "Valider l'AIPD" }).click();
  await page.getByText("Validée").first().waitFor();

  // Une AIPD validée est définitive : plus aucun champ ni bouton d'édition.
  await expect(page.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Valider l'AIPD" })).toHaveCount(0);

  const activityUrl = page.url().replace(/\/aipd$/, "");
  await page.goto(activityUrl);
  await page.getByRole("button", { name: "Publier" }).click();
  await expect(page.getByText("Publié")).toBeVisible();

  // --- Consentement versionné ---
  await page.getByRole("link", { name: "Consentement versionné →" }).click();
  await expect(page.getByText("Aucune version de consentement publiée")).toBeVisible();

  await page.locator('input[name="title"]').fill("Notice d'information biométrique v1");
  await page.locator('textarea[name="content"]').fill("Vos données biométriques sont utilisées pour le contrôle d'accès.");
  await page.getByRole("button", { name: "Publier la version 1" }).click();
  await expect(page.getByText("Version 1 — Notice d'information biométrique v1")).toBeVisible();
  await expect(page.getByText("En vigueur")).toBeVisible();

  await page.getByRole("button", { name: "Donner mon consentement" }).click();
  await expect(page.getByText(/Vous avez consenti le/)).toBeVisible();

  await page.getByRole("button", { name: "Révoquer mon consentement" }).click();
  await expect(page.getByRole("button", { name: "Donner mon consentement" })).toBeVisible();

  await page.getByRole("button", { name: "Donner mon consentement" }).click();
  await expect(page.getByText(/Vous avez consenti le/)).toBeVisible();

  // Publier une nouvelle version remplace l'ancienne : le consentement
  // donné à la v1 reste affiché comme preuve historique, mais la v1
  // n'est plus "En vigueur" et ne propose plus d'action de consentement.
  await page.locator('input[name="title"]').fill("Notice d'information biométrique v2");
  await page.locator('textarea[name="content"]').fill("Version mise à jour de la notice.");
  await page.getByRole("button", { name: "Publier la version 2" }).click();

  await expect(page.getByText("Version 2 — Notice d'information biométrique v2")).toBeVisible();
  await expect(page.getByText("Remplacée")).toBeVisible();
  await expect(page.getByText("Version 1 — Notice d'information biométrique v1")).toBeVisible();
});
