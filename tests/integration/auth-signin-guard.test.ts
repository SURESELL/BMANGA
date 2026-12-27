import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { isUserAllowedToSignIn } from "@/lib/account-status";

// Trouvaille Vercel ("Disabled Google-linked users can repeatedly obtain
// fresh authorized sessions") : le provider Google (adapter Prisma) ne
// passe jamais par authorize(), qui est le seul endroit où isActive/
// deletedAt étaient vérifiés auparavant. isUserAllowedToSignIn() est
// maintenant appelée pour toute connexion (Google comme Credentials) via
// le callback signIn de lib/auth.ts.

const suffix = `test-signin-guard-${Date.now()}`;
let org: { id: string };
let user: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Signin Guard Org ${suffix}`, slug: `signin-guard-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `signin-guard-${suffix}@preuvia.test`, organizationId: org.id, role: "ORG_ADMIN", isActive: true },
  });
});

afterAll(async () => {
  await db.user.deleteMany({ where: { id: user.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("isUserAllowedToSignIn", () => {
  it("allows a normal active account", async () => {
    await expect(isUserAllowedToSignIn(user.id)).resolves.toBe(true);
  });

  it("rejects a deactivated account, even without a deletion date", async () => {
    await db.user.update({ where: { id: user.id }, data: { isActive: false } });
    await expect(isUserAllowedToSignIn(user.id)).resolves.toBe(false);
    await db.user.update({ where: { id: user.id }, data: { isActive: true } });
  });

  it("rejects a soft-deleted account, even if isActive was left true", async () => {
    await db.user.update({ where: { id: user.id }, data: { deletedAt: new Date() } });
    await expect(isUserAllowedToSignIn(user.id)).resolves.toBe(false);
    await db.user.update({ where: { id: user.id }, data: { deletedAt: null } });
  });

  it("rejects an id that no longer exists", async () => {
    await expect(isUserAllowedToSignIn("does-not-exist")).resolves.toBe(false);
  });
});
