import { test, expect } from "@playwright/test";
import { registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Faille critique trouvée par le scanner de sécurité Vercel puis confirmée
// par une preuve de concept locale : PATCH /api/epi/[id] et
// PATCH /api/haccp/[id] passaient le corps de la requête quasi tel quel en
// `data` à Prisma (seules quelques clés scalaires comme `organizationId`
// étaient retirées par `omitProtectedFields`). Prisma interprète un nom de
// relation (`organization`, `plan`) comme une écriture imbriquée sur la
// ressource liée : un appelant n'ayant que la permission "epi:update" ou
// "haccp:update" (rôle minimum SITE_MANAGER, voir lib/rbac.ts) pouvait ainsi
// modifier n'importe quel champ de son organisation, y COMPRIS promouvoir
// n'importe quel compte de celle-ci — le sien inclus — en SUPER_ADMIN via
// `{ "organization": { "update": { "users": { "updateMany": { "where": {...},
// "data": { "role": "SUPER_ADMIN" } } } } } }`. Corrigé en remplaçant la
// liste noire par des schémas Zod stricts (`.strict()`) qui n'acceptent que
// les champs scalaires légitimes de chaque ressource.

const suffix = `e2e-mass-assign-${Date.now()}`;

test.afterAll(async () => {
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un PATCH EPI/HACCP ne peut pas réécrire l'organisation ni escalader un rôle via une écriture Prisma imbriquée", async ({
  page,
}) => {
  const account = await registerAndEnrollAdminViaUI(page, suffix);

  const orgBefore = await page.request.get("/api/organizations/me").then((r) => r.json());
  const usersBefore = await page.request.get("/api/users/org").then((r) => r.json());
  const selfBefore = usersBefore.find((u: { email: string }) => u.email === account.email);
  expect(selfBefore.role).not.toBe("SUPER_ADMIN");

  const epi = await page.request
    .post("/api/epi", { data: { name: `Casque E2E ${suffix}`, category: "Protection de la tête (casque)" } })
    .then((r) => r.json());

  const maliciousEpiPatch = await page.request.patch(`/api/epi/${epi.id}`, {
    data: {
      resourceType: "epi",
      organization: {
        update: {
          name: "ORG RENOMMEE PAR UN SITE_MANAGER",
          users: { updateMany: { where: { id: selfBefore.id }, data: { role: "SUPER_ADMIN" } } },
        },
      },
    },
  });
  expect(maliciousEpiPatch.status()).toBe(400);

  const plan = await page.request
    .post("/api/haccp", { data: { name: `Plan HACCP E2E ${suffix}` } })
    .then((r) => r.json());

  const maliciousHaccpPatch = await page.request.patch(`/api/haccp/${plan.id}`, {
    data: {
      resourceType: "plan",
      organization: {
        update: {
          users: { updateMany: { where: { id: selfBefore.id }, data: { role: "SUPER_ADMIN" } } },
        },
      },
    },
  });
  expect(maliciousHaccpPatch.status()).toBe(400);

  const orgAfter = await page.request.get("/api/organizations/me").then((r) => r.json());
  expect(orgAfter.name).toBe(orgBefore.name);

  const usersAfter = await page.request.get("/api/users/org").then((r) => r.json());
  const selfAfter = usersAfter.find((u: { email: string }) => u.email === account.email);
  expect(selfAfter.role).toBe(selfBefore.role);
  expect(selfAfter.role).not.toBe("SUPER_ADMIN");
});
