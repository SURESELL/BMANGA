import { test, expect } from "@playwright/test";
import {
  cleanupOrgByName,
  createSuperAdminDirect,
  captureActivationToken,
  captureExpiredActivationToken,
  loginViaUI,
  totpCodeFor,
  e2eDb,
} from "./helpers";

// Couvre en navigateur réel le chantier P0 "droits et non-régression" (§2 du
// prompt PREUVIA_360_PROMPT_CLAUDE_CODE.md) : mandats consultant bornés par
// date, lien d'activation à usage unique remplaçant le mot de passe
// temporaire ("jamais de mot de passe transmis"), et l'isolation
// inter-cabinets du scénario T01 (§9) — deux cabinets, deux clients, un
// mandat révoqué, une invitation expirée, aucun accès croisé via URL
// directe. Le même utilisateur ne pouvant porter qu'un seul rôle à la fois
// dans ce schéma (User.role est un champ unique, pas un ensemble), le volet
// "même utilisateur avec deux rôles" de T01 est couvert au niveau
// Prisma/lib par tests/integration/consultant-rights.test.ts ; ce test-ci
// se concentre sur ce qu'un navigateur peut exercer : trois identités
// distinctes (plateforme, cabinet A, cabinet B), chacune dans son propre
// contexte de navigateur pour ne jamais partager de cookie de session, et
// aucune fuite via URL devinée.
const suffix = `e2e-consultant-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
  // Les comptes SUPER_ADMIN/CONSULTANT créés directement en base et les
  // cabinets eux-mêmes ne sont rattachés à aucune organisation : non couverts
  // par cleanupOrgByName. Utilisateurs avant cabinets (User référence
  // ConsultancyWorkspace, jamais l'inverse).
  await e2eDb.user.deleteMany({ where: { email: { contains: suffix } } });
  await e2eDb.consultancyWorkspace.deleteMany({ where: { name: { contains: suffix } } });
});

test("mandats bornés, lien d'activation à usage unique et isolation inter-cabinets (T01)", async ({ browser }) => {
  const admin = await createSuperAdminDirect(suffix);
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await loginViaUI(adminPage, admin.email, admin.password, totpCodeFor(admin.mfaSecret));

  // --- Provisionnement de deux cabinets distincts (réservé SUPER_ADMIN) ---
  const cabinetAName = `Cabinet A ${suffix}`;
  const cabinetBName = `Cabinet B ${suffix}`;
  const ownerAEmail = `e2e-ownera-${suffix}@cabinet.test`;
  const ownerBEmail = `e2e-ownerb-${suffix}@cabinet.test`;

  await adminPage.goto("/admin/consultancy-workspaces");
  await adminPage.getByRole("button", { name: "Nouveau cabinet" }).click();
  await adminPage.locator('input[name="name"]').fill(cabinetAName);
  await adminPage.locator('input[name="ownerEmail"]').fill(ownerAEmail);
  await adminPage.getByRole("button", { name: "Créer le cabinet" }).click();
  await expect(adminPage.getByText(`lien d'activation envoyé à ${ownerAEmail}`)).toBeVisible();
  // Jamais de mot de passe affiché (§2).
  await expect(adminPage.getByText(/mot de passe temporaire/i)).toHaveCount(0);
  // "Nouveau cabinet" bascule l'affichage du formulaire (toggle) : il faut
  // d'abord fermer le bloc de confirmation pour repartir d'un état propre,
  // sans quoi le prochain clic referme le formulaire au lieu de l'ouvrir.
  await adminPage.getByRole("button", { name: "Fermer" }).click();

  await adminPage.getByRole("button", { name: "Nouveau cabinet" }).click();
  await adminPage.locator('input[name="name"]').fill(cabinetBName);
  await adminPage.locator('input[name="ownerEmail"]').fill(ownerBEmail);
  await adminPage.getByRole("button", { name: "Créer le cabinet" }).click();
  await expect(adminPage.getByText(`lien d'activation envoyé à ${ownerBEmail}`)).toBeVisible();
  await adminContext.close();

  // --- Activation du consultant A, dans son propre contexte (jamais de
  // cookie partagé avec la plateforme ou l'autre cabinet) ---
  const tokenA = await captureActivationToken(ownerAEmail);
  const consultantAPassword = "ConsultantA123";
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();
  await pageA.goto(`/activate?token=${tokenA}`);
  const passwordInputsA = pageA.locator('input[autocomplete="new-password"]');
  await passwordInputsA.nth(0).fill(consultantAPassword);
  await passwordInputsA.nth(1).fill(consultantAPassword);
  await pageA.getByRole("button", { name: "Activer mon compte" }).click();
  await expect(pageA.getByText("Compte activé")).toBeVisible();
  await pageA.waitForURL("**/login", { timeout: 10_000 });

  // Le jeton est à usage unique : le réutiliser doit être refusé.
  const reuseResponse = await pageA.request.post("/api/auth/activate", {
    data: { token: tokenA, password: "AutrePass123" },
  });
  expect(reuseResponse.ok()).toBe(false);

  await loginViaUI(pageA, ownerAEmail, consultantAPassword);
  await pageA.waitForURL("**/dashboard", { timeout: 10_000 });

  // --- Cabinet A crée son client via le parcours "Préparer les accès" en 2 temps ---
  const clientAName = `E2E Org ${suffix} Client A`;
  const clientAAdminEmail = `e2e-admina-${suffix}@clienta.test`;
  await pageA.goto("/consultant");
  await pageA.getByRole("button", { name: "Nouveau client" }).click();
  await pageA.locator('input[name="name"]').fill(clientAName);
  await pageA.locator('input[name="adminEmail"]').fill(clientAAdminEmail);
  await pageA.getByRole("button", { name: "Préparer les accès" }).click();
  await expect(pageA.getByText("Confirmer l'envoi")).toBeVisible();
  await expect(pageA.getByText(clientAName)).toBeVisible();
  await pageA.getByRole("button", { name: "Confirmer et envoyer" }).click();
  await expect(pageA.getByText(`lien d'activation envoyé à ${clientAAdminEmail}`)).toBeVisible();

  const clientsA: Array<{ id: string; name: string }> = await pageA.request
    .get("/api/consultant/clients")
    .then((r) => r.json());
  const clientA = clientsA.find((c) => c.name === clientAName);
  expect(clientA).toBeTruthy();

  // Accès actif : la fiche client est consultable.
  await pageA.goto(`/consultant/clients/${clientA!.id}`);
  await expect(pageA.getByText(clientAName)).toBeVisible();

  // --- Invitation expirée : rejetée par /api/auth/activate ---
  const expiredToken = await captureExpiredActivationToken(clientAAdminEmail);
  const expiredResponse = await pageA.request.post("/api/auth/activate", {
    data: { token: expiredToken, password: "ClientAPass123" },
  });
  expect(expiredResponse.ok()).toBe(false);

  // --- Cabinet B : deuxième consultant, deuxième client, dans son propre
  // contexte, pour vérifier l'isolation croisée ---
  const tokenB = await captureActivationToken(ownerBEmail);
  const consultantBPassword = "ConsultantB123";
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await pageB.goto(`/activate?token=${tokenB}`);
  const passwordInputsB = pageB.locator('input[autocomplete="new-password"]');
  await passwordInputsB.nth(0).fill(consultantBPassword);
  await passwordInputsB.nth(1).fill(consultantBPassword);
  await pageB.getByRole("button", { name: "Activer mon compte" }).click();
  await expect(pageB.getByText("Compte activé")).toBeVisible();
  await pageB.waitForURL("**/login", { timeout: 10_000 });
  await loginViaUI(pageB, ownerBEmail, consultantBPassword);
  await pageB.waitForURL("**/dashboard", { timeout: 10_000 });

  // Cabinet B n'a aucun mandat sur le client de Cabinet A : accès refusé même
  // en forçant l'URL directement (pas de fuite via simple devinette d'ID).
  await pageB.goto(`/consultant/clients/${clientA!.id}`);
  await expect(pageB.getByText("Page introuvable")).toBeVisible();

  const clientBName = `E2E Org ${suffix} Client B`;
  const clientBAdminEmail = `e2e-adminb-${suffix}@clientb.test`;
  await pageB.goto("/consultant");
  await pageB.getByRole("button", { name: "Nouveau client" }).click();
  await pageB.locator('input[name="name"]').fill(clientBName);
  await pageB.locator('input[name="adminEmail"]').fill(clientBAdminEmail);
  await pageB.getByRole("button", { name: "Préparer les accès" }).click();
  await pageB.getByRole("button", { name: "Confirmer et envoyer" }).click();
  await expect(pageB.getByText(`lien d'activation envoyé à ${clientBAdminEmail}`)).toBeVisible();
  await contextB.close();

  // --- Révocation du mandat de Cabinet A sur son client, via le vrai bouton UI ---
  pageA.on("dialog", (dialog) => dialog.accept());
  await pageA.goto("/consultant");
  await pageA.getByRole("button", { name: "Révoquer" }).first().click();
  await expect(pageA.getByText(clientAName)).toHaveCount(0);

  // Mandat révoqué == traité comme révoqué immédiatement : plus aucun accès à
  // la fiche détaillée, même en connaissant toujours l'identifiant.
  await pageA.goto(`/consultant/clients/${clientA!.id}`);
  await expect(pageA.getByText("Page introuvable")).toBeVisible();

  await contextA.close();
});
