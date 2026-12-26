import { test, expect } from "@playwright/test";
import { e2eDb } from "./helpers";

// Le bouton "Partager" de /certificates pointe vers une page publique
// /verify/[code] (DEC-11) : accessible sans connexion, elle confirme
// l'authenticité d'un certificat à un tiers. Vérifie le cas valide (nom +
// formation affichés) et le cas invalide (aucune fuite d'information).

const suffix = `e2e-verify-${Date.now()}`;
let orgId: string;
let userId: string;
let verifyCode: string;

test.beforeAll(async () => {
  const org = await e2eDb.organization.create({
    data: { name: `E2E Verify Org ${suffix}`, slug: `e2e-verify-org-${suffix}` },
  });
  orgId = org.id;
  const user = await e2eDb.user.create({
    data: {
      organizationId: org.id,
      email: `verify-${suffix}@preuvia.test`,
      name: "Titulaire Test",
      role: "VIEWER",
      passwordHash: "x",
    },
  });
  userId = user.id;
  const certificate = await e2eDb.certificate.create({
    data: { userId: user.id, title: `Formation E2E ${suffix}` },
  });
  verifyCode = certificate.verifyCode;
});

test.afterAll(async () => {
  await e2eDb.certificate.deleteMany({ where: { userId } });
  await e2eDb.user.deleteMany({ where: { organizationId: orgId } });
  await e2eDb.organization.delete({ where: { id: orgId } });
  await e2eDb.$disconnect();
});

test("un code de vérification valide affiche le titulaire et la formation sans connexion", async ({ page }) => {
  const response = await page.goto(`/verify/${verifyCode}`);
  expect(response?.status()).toBe(200);

  await expect(page.getByText("Certificat authentique", { exact: true })).toBeVisible();
  await expect(page.getByText("Titulaire Test")).toBeVisible();
  await expect(page.getByText(`Formation E2E ${suffix}`)).toBeVisible();
});

test("un code invalide n'affiche aucune information de certificat", async ({ page }) => {
  await page.goto("/verify/ce-code-n-existe-pas");

  await expect(page.getByText("Code invalide")).toBeVisible();
  await expect(page.getByText("Titulaire Test")).toHaveCount(0);
});
