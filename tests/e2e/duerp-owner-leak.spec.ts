import { test, expect } from "@playwright/test";
import { e2eDb, registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Faille signalée par le scanner de sécurité Vercel ("Automatic risk
// attachment exposes action owners' password hashes and MFA secrets") :
// GET /api/duerp/[id] faisait `actionPlans: { include: { owner: true } }`.
// `owner` est un User complet — sans `select`, Prisma renvoie TOUS ses
// champs scalaires dans la réponse JSON, y compris `passwordHash` et
// `mfaSecret`/`mfaBackupCodes` (stockés en clair, voir prisma/schema.prisma)
// de quiconque est désigné responsable d'un plan d'action rattaché à un
// risque du DUERP — exposés à n'importe quel compte authentifié de
// l'organisation (cette route ne vérifie même aucun rôle). Même défaut
// trouvé et corrigé dans app/(dashboard)/duerp/[id]/page.tsx et
// app/(dashboard)/risks/[id]/page.tsx (non exploitable depuis ces deux
// pages, Server Components dont la donnée brute n'atteint jamais le
// navigateur, mais le même correctif y a été appliqué par prudence).

const suffix = `e2e-duerp-owner-leak-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("GET /api/duerp/[id] ne renvoie jamais le hash de mot de passe ni le secret MFA du responsable d'un plan d'action", async ({
  page,
}) => {
  const account = await registerAndEnrollAdminViaUI(page, suffix);
  const owner = await e2eDb.user.findUniqueOrThrow({ where: { email: account.email } });
  expect(owner.passwordHash).toBeTruthy();
  expect(owner.mfaSecret).toBeTruthy();

  const duerp = await e2eDb.dUERP.create({ data: { organizationId: owner.organizationId!, year: 2026 } });
  const risk = await e2eDb.risk.create({
    data: {
      organizationId: owner.organizationId!,
      hazardDescription: "Risque E2E fuite de secrets",
      duerps: { connect: { id: duerp.id } },
    },
  });
  await e2eDb.actionPlan.create({
    data: {
      organizationId: owner.organizationId!,
      riskId: risk.id,
      title: "Plan d'action E2E",
      ownerId: owner.id,
    },
  });

  const res = await page.request.get(`/api/duerp/${duerp.id}`);
  expect(res.status()).toBe(200);
  const bodyText = await res.text();

  expect(bodyText).not.toContain(owner.passwordHash);
  expect(bodyText).not.toContain(owner.mfaSecret);
  for (const code of owner.mfaBackupCodes) {
    expect(bodyText).not.toContain(code);
  }

  // La fonctionnalité légitime (afficher le nom du responsable) doit
  // continuer de fonctionner : ce n'est pas une suppression aveugle du champ.
  const body = JSON.parse(bodyText);
  expect(body.risks[0].actionPlans[0].owner.name).toBe(owner.name);
});
