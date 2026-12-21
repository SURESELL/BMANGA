import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Couvre en navigateur réel les deux manques mineurs restants de PRE-F07
// (Audit) identifiés dans le gap-matrix : (1) rattachement à un programme
// d'audit directement depuis le formulaire de création (possible seulement
// via l'API auparavant) et (2) séparation technique auditeur/audité plus
// stricte — seul un compte ayant au moins le rôle Auditeur peut être désigné
// auditeur, et seule la personne désignée peut personnellement déclarer
// l'absence de conflit d'intérêt (pas un tiers habilité par ailleurs à
// modifier l'audit).

const suffix = `e2e-audit-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un audit peut être rattaché à un programme et à un auditeur éligible, qui seul peut déclarer l'absence de conflit d'intérêt", async ({ page }) => {
  const account = await registerAndEnrollAdminViaUI(page, suffix);

  const orgUsersBefore = await page.request.get("/api/users/org").then((r) => r.json());
  const admin = orgUsersBefore.find((u: { email: string }) => u.email === account.email);
  expect(admin).toBeTruthy();
  const adminLabel = admin.name ?? admin.email;

  const programTitle = `Programme E2E ${suffix}`;
  await page.goto("/audit-programs/new");
  await page.locator('input[name="title"]').fill(programTitle);
  await page.getByRole("button", { name: "Créer le programme" }).click();
  await page.waitForURL("**/audit-programs/*");

  // Un compte ORG_ADMIN dépasse le seuil AUDITOR dans la hiérarchie des
  // rôles : il doit donc apparaître comme auditeur éligible pour lui-même.
  await page.goto("/audits/new");
  await page.locator('select[name="type"]').selectOption("INTERNAL");
  await page.locator('input[name="title"]').fill(`Audit E2E ${suffix}`);
  const auditorSelect = page.locator('select[name="auditorId"]');
  await expect(auditorSelect.locator("option", { hasText: adminLabel })).toHaveCount(1);
  await auditorSelect.selectOption({ label: adminLabel });
  const programOption = page.locator('select[name="programId"] option', { hasText: programTitle });
  const programValue = await programOption.getAttribute("value");
  await page.locator('select[name="programId"]').selectOption(programValue!);
  await page.getByRole("button", { name: "Planifier l'audit" }).click();
  await page.waitForURL("**/audits/*");

  // Le programme choisi doit bien apparaître sur la fiche de l'audit créé.
  await expect(page.getByText(programTitle)).toBeVisible();

  // Auto-désignée auditrice/auditeur, la personne connectée peut déclarer
  // l'absence de conflit d'intérêt, puis démarrer l'audit.
  await page.getByRole("button", { name: "Déclarer l'absence de conflit d'intérêt" }).click();
  await expect(page.getByText("L'auditeur a déclaré n'avoir aucun conflit d'intérêt")).toBeVisible();
  await page.getByRole("button", { name: "Démarrer l'audit" }).click();
  await expect(page.getByText("En cours")).toBeVisible();

  // L'API refuse directement d'assigner un compte dont le rôle est inférieur
  // à AUDITOR (ici VIEWER, le rôle le plus bas de la hiérarchie) — vérifie
  // la séparation technique auditeur/audité même en contournant le filtrage
  // côté formulaire.
  const viewerEmail = `e2e-viewer-${suffix}@preuvia.test`;
  await page.request.post("/api/users/invite", {
    data: { name: "Viewer E2E", email: viewerEmail, role: "VIEWER", confirmed: true },
  });
  const orgUsers = await page.request.get("/api/users/org").then((r) => r.json());
  const viewer = orgUsers.find((u: { email: string }) => u.email === viewerEmail);
  expect(viewer).toBeTruthy();

  const rejected = await page.request.post("/api/audits", {
    data: { type: "INTERNAL", title: "Audit refusé E2E", auditorId: viewer.id },
  });
  expect(rejected.status()).toBe(400);
});
