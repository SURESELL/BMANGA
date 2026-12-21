import { test, expect } from "@playwright/test";
import * as OTPAuth from "otpauth";
import { e2eDb, loginViaUI, totpCodeFor } from "./helpers";
import { hashPassword } from "../../lib/password";

// Couvre en navigateur réel la relance de fin de mandat
// (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2, extension P0) : bannière client
// quand un mandat cabinet actif approche de sa fin (fenêtre J-30), demande
// de rendez-vous avec créneaux proposés et durée minimale de 2h, réception
// côté consultant, puis confirmation avec une date retenue — vérifiée des
// deux côtés. Les comptes sont créés directement en base (mfaEnabled avec
// un secret connu du test) plutôt que via le parcours d'inscription complet,
// pour isoler ce qui est spécifique à ce chantier ; l'isolation
// inter-cabinets et le parcours d'activation sont déjà couverts par
// tests/e2e/consultant-rights.spec.ts.
const suffix = `e2e-consult-req-${Date.now()}`;

const workspaceName = `Cabinet Relance ${suffix}`;
const clientOrgName = `E2E Org ${suffix}`;
const consultantEmail = `e2e-consultant-${suffix}@cabinet.test`;
const clientAdminEmail = `e2e-admin-${suffix}@client.test`;
const password = "TestPass123";

let workspaceId: string;
let organizationId: string;

test.afterAll(async () => {
  await e2eDb.consultationRequest.deleteMany({ where: { organizationId } });
  await e2eDb.consultantClientAccess.deleteMany({ where: { organizationId } });
  await e2eDb.user.deleteMany({ where: { email: { contains: suffix } } });
  await e2eDb.organization.deleteMany({ where: { name: clientOrgName } });
  await e2eDb.consultancyWorkspace.deleteMany({ where: { name: workspaceName } });
});

test.beforeAll(async () => {
  const workspace = await e2eDb.consultancyWorkspace.create({
    data: { name: workspaceName, slug: `cabinet-relance-${suffix}` },
  });
  workspaceId = workspace.id;

  const consultantMfaSecret = new OTPAuth.Secret({ size: 20 }).base32;
  await e2eDb.user.create({
    data: {
      email: consultantEmail,
      name: "E2E Consultant",
      role: "CONSULTANT",
      consultancyWorkspaceId: workspaceId,
      passwordHash: await hashPassword(password),
      mfaEnabled: true,
      mfaSecret: consultantMfaSecret,
      isActive: true,
    },
  });

  const organization = await e2eDb.organization.create({
    data: { name: clientOrgName, slug: `e2e-org-${suffix}` },
  });
  organizationId = organization.id;

  const clientMfaSecret = new OTPAuth.Secret({ size: 20 }).base32;
  await e2eDb.user.create({
    data: {
      email: clientAdminEmail,
      name: "E2E Client Admin",
      role: "ORG_ADMIN",
      organizationId,
      passwordHash: await hashPassword(password),
      mfaEnabled: true,
      mfaSecret: clientMfaSecret,
      isActive: true,
    },
  });

  // Mandat actif dont l'échéance tombe dans la fenêtre de relance (J-30) :
  // ni déjà expiré, ni trop loin pour déclencher la bannière.
  const validUntil = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
  await e2eDb.consultantClientAccess.create({
    data: { consultancyWorkspaceId: workspaceId, organizationId, status: "ACTIVE", validUntil },
  });

  test.info().annotations.push(
    { type: "consultantMfaSecret", description: consultantMfaSecret },
    { type: "clientMfaSecret", description: clientMfaSecret }
  );
});

test("relance de fin de mandat : bannière, demande client, confirmation consultant", async ({ browser }) => {
  const consultant = await e2eDb.user.findUniqueOrThrow({ where: { email: consultantEmail } });
  const clientAdmin = await e2eDb.user.findUniqueOrThrow({ where: { email: clientAdminEmail } });

  // --- Côté client : la bannière de relance apparaît sur /dashboard ---
  const clientContext = await browser.newContext();
  const clientPage = await clientContext.newPage();
  await loginViaUI(clientPage, clientAdminEmail, password, totpCodeFor(clientAdmin.mfaSecret!));
  await clientPage.waitForURL("**/dashboard", { timeout: 10_000 });
  await expect(clientPage.getByText(/Votre accompagnement arrive à échéance le/)).toBeVisible();

  await clientPage.getByRole("link", { name: "Planifier un rendez-vous" }).click();
  await clientPage.waitForURL("**/consultation-request", { timeout: 10_000 });

  // Mode par défaut (Visio) conservé ; un créneau futur et la durée minimale
  // (120 min, déjà pré-remplie) suffisent à soumettre la demande.
  const futureSlot = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  futureSlot.setMinutes(0, 0, 0);
  const slotLocalValue = futureSlot.toISOString().slice(0, 16);
  await clientPage.locator('input[type="datetime-local"]').first().fill(slotLocalValue);
  await clientPage.locator('textarea').fill("Besoin de renouveler notre accompagnement QHSE.");
  await clientPage.getByRole("button", { name: "Envoyer la demande" }).click();
  await expect(clientPage.getByText("Votre demande a été envoyée.")).toBeVisible();
  await clientContext.close();

  const createdRequest = await e2eDb.consultationRequest.findFirstOrThrow({ where: { organizationId } });
  expect(createdRequest.status).toBe("PENDING");
  expect(createdRequest.durationMinutes).toBeGreaterThanOrEqual(120);

  // --- Côté consultant : la demande apparaît, en attente, dans son propre contexte ---
  const consultantContext = await browser.newContext();
  const consultantPage = await consultantContext.newPage();
  await loginViaUI(consultantPage, consultantEmail, password, totpCodeFor(consultant.mfaSecret!));
  await consultantPage.waitForURL("**/dashboard", { timeout: 10_000 });

  await consultantPage.goto("/consultant/consultation-requests");
  await expect(consultantPage.getByText(clientOrgName)).toBeVisible();
  await expect(consultantPage.getByText("En attente")).toBeVisible();

  // Aucune confirmation sans date retenue.
  await consultantPage.getByRole("button", { name: "Confirmer" }).click();
  await expect(consultantPage.getByText("Choisissez une date et heure avant de confirmer.")).toBeVisible();

  const retainedSlot = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
  retainedSlot.setMinutes(0, 0, 0);
  await consultantPage.locator('input[type="datetime-local"]').fill(retainedSlot.toISOString().slice(0, 16));
  await consultantPage.getByRole("button", { name: "Confirmer" }).click();
  await expect(consultantPage.getByText(/Rendez-vous confirmé pour le/)).toBeVisible();
  await consultantContext.close();

  const confirmedRequest = await e2eDb.consultationRequest.findUniqueOrThrow({ where: { id: createdRequest.id } });
  expect(confirmedRequest.status).toBe("CONFIRMED");
  expect(confirmedRequest.scheduledAt).not.toBeNull();
  expect(confirmedRequest.respondedByUserId).toBe(consultant.id);

  // --- Retour côté client : l'historique reflète la confirmation, et la
  // bannière de relance a disparu puisqu'une demande CONFIRMED existe déjà ---
  const client2Context = await browser.newContext();
  const client2Page = await client2Context.newPage();
  await loginViaUI(client2Page, clientAdminEmail, password, totpCodeFor(clientAdmin.mfaSecret!));
  await client2Page.waitForURL("**/dashboard", { timeout: 10_000 });
  await expect(client2Page.getByText(/Votre accompagnement arrive à échéance le/)).toHaveCount(0);

  await client2Page.goto("/consultation-request");
  // Le libellé de statut dans l'historique est suivi de la date retenue entre
  // parenthèses ("Confirmé (27/12/2026 16:00:00)") : seul motif qui distingue
  // cette ligne d'historique du bandeau "Vous avez déjà une demande ...
  // confirmée" (qui contient aussi la sous-chaîne "confirmé").
  await expect(client2Page.getByText(/Confirmé \(/)).toBeVisible();
  await client2Context.close();
});
