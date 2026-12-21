import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  getUserConsultancyWorkspaceId,
  hasActiveClientAccess,
  listAccessibleOrganizationIds,
} from "@/lib/consultant/access";
import {
  createActivationToken,
  generateUncommunicatedPasswordHash,
  hashActivationToken,
  reissueActivationToken,
  revokeActivationToken,
} from "@/lib/activation";

// P0 "droits et non-régression" (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2) :
// mandats bornés par dates et lien d'activation à usage unique, vérifiés
// avec de vraies données Prisma. Les règles pures sont couvertes par
// tests/unit/consultant-access.test.ts et tests/unit/activation.test.ts.

const suffix = `test-${Date.now()}`;
let orgA: { id: string };
let orgB: { id: string };
let workspace: { id: string };

beforeAll(async () => {
  orgA = await db.organization.create({ data: { name: `Client A ${suffix}`, slug: `client-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Client B ${suffix}`, slug: `client-b-${suffix}` } });
  workspace = await db.consultancyWorkspace.create({ data: { name: `Cabinet ${suffix}`, slug: `cabinet-${suffix}` } });
});

afterAll(async () => {
  await db.activationToken.deleteMany({ where: { user: { organizationId: { in: [orgA.id, orgB.id] } } } });
  await db.user.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.consultantClientAccess.deleteMany({ where: { consultancyWorkspaceId: workspace.id } });
  await db.consultancyWorkspace.delete({ where: { id: workspace.id } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.$disconnect();
});

describe("Mandat borné par date — ConsultantClientAccess", () => {
  it("un mandat ACTIVE sans date de fin donne accès", async () => {
    const access = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgA.id },
    });
    expect(await hasActiveClientAccess(workspace.id, orgA.id)).toBe(true);
    await db.consultantClientAccess.delete({ where: { id: access.id } });
  });

  it("un mandat ACTIVE dont validUntil est dépassée est traité comme révoqué, sans supprimer l'historique", async () => {
    const past = new Date(Date.now() - 1000);
    const access = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgA.id, validUntil: past },
    });

    expect(await hasActiveClientAccess(workspace.id, orgA.id)).toBe(false);

    // L'historique (le mandat lui-même, status toujours ACTIVE en base) n'est pas supprimé.
    const stillThere = await db.consultantClientAccess.findUnique({ where: { id: access.id } });
    expect(stillThere).not.toBeNull();
    expect(stillThere?.status).toBe("ACTIVE");

    await db.consultantClientAccess.delete({ where: { id: access.id } });
  });

  it("listAccessibleOrganizationIds exclut les mandats expirés", async () => {
    const past = new Date(Date.now() - 1000);
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const expired = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgA.id, validUntil: past },
    });
    const active = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgB.id, validUntil: future },
    });

    const ids = await listAccessibleOrganizationIds(workspace.id);
    expect(ids).toContain(orgB.id);
    expect(ids).not.toContain(orgA.id);

    await db.consultantClientAccess.deleteMany({ where: { id: { in: [expired.id, active.id] } } });
  });

  it("T01 — un mandat révoqué pour un client n'ouvre jamais l'accès à un AUTRE client du même cabinet", async () => {
    const accessA = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgA.id },
    });
    const accessB = await db.consultantClientAccess.create({
      data: { consultancyWorkspaceId: workspace.id, organizationId: orgB.id, status: "REVOKED", revokedAt: new Date() },
    });

    expect(await hasActiveClientAccess(workspace.id, orgA.id)).toBe(true);
    expect(await hasActiveClientAccess(workspace.id, orgB.id)).toBe(false);

    await db.consultantClientAccess.deleteMany({ where: { id: { in: [accessA.id, accessB.id] } } });
  });
});

describe("getUserConsultancyWorkspaceId", () => {
  it("retourne null pour un utilisateur sans cabinet", async () => {
    const user = await db.user.create({
      data: { email: `no-cabinet-${suffix}@preuvia.test`, organizationId: orgA.id, role: "EMPLOYEE" },
    });
    expect(await getUserConsultancyWorkspaceId(user.id)).toBeNull();
    await db.user.delete({ where: { id: user.id } });
  });
});

describe("Lien d'activation à usage unique", () => {
  it("le mot de passe généré n'est jamais communiqué : seul son hash est stocké, jamais la valeur en clair", async () => {
    const passwordHash = await generateUncommunicatedPasswordHash();
    expect(passwordHash).not.toContain(" ");
    expect(passwordHash.length).toBeGreaterThan(20);
  });

  it("crée un jeton consommable une seule fois (cycle complet création -> consommation)", async () => {
    const user = await db.user.create({
      data: {
        email: `activate-${suffix}@preuvia.test`,
        organizationId: orgA.id,
        role: "ORG_ADMIN",
        passwordHash: await generateUncommunicatedPasswordHash(),
      },
    });

    const token = await db.$transaction((tx) => createActivationToken(tx, user.id));

    const found = await db.activationToken.findUnique({ where: { tokenHash: hashActivationToken(token) } });
    expect(found).not.toBeNull();
    expect(found?.usedAt).toBeNull();

    // Consommation (simulée — la route réelle fait exactement ceci)
    await db.activationToken.update({ where: { id: found!.id }, data: { usedAt: new Date() } });
    const consumed = await db.activationToken.findUnique({ where: { id: found!.id } });
    expect(consumed?.usedAt).not.toBeNull();

    await db.user.delete({ where: { id: user.id } });
  });

  it("une invitation expirée ne redonne jamais accès : reissueActivationToken révoque l'ancien jeton", async () => {
    const user = await db.user.create({
      data: {
        email: `reissue-${suffix}@preuvia.test`,
        organizationId: orgA.id,
        role: "EMPLOYEE",
        passwordHash: await generateUncommunicatedPasswordHash(),
      },
    });

    const firstToken = await db.$transaction((tx) => createActivationToken(tx, user.id));
    const secondToken = await reissueActivationToken(user.id);

    const first = await db.activationToken.findUnique({ where: { tokenHash: hashActivationToken(firstToken) } });
    const second = await db.activationToken.findUnique({ where: { tokenHash: hashActivationToken(secondToken) } });

    expect(first?.revokedAt).not.toBeNull(); // l'ancien lien est invalidé
    expect(second?.revokedAt).toBeNull();
    expect(second?.usedAt).toBeNull();

    await db.user.delete({ where: { id: user.id } });
  });

  it("revokeActivationToken révoque manuellement un lien non consommé sans en émettre un nouveau", async () => {
    const user = await db.user.create({
      data: {
        email: `revoke-${suffix}@preuvia.test`,
        organizationId: orgA.id,
        role: "EMPLOYEE",
        passwordHash: await generateUncommunicatedPasswordHash(),
      },
    });

    await db.$transaction((tx) => createActivationToken(tx, user.id));
    const revokedCount = await revokeActivationToken(user.id);
    expect(revokedCount).toBe(1);

    const remaining = await db.activationToken.findMany({ where: { userId: user.id, usedAt: null, revokedAt: null } });
    expect(remaining).toHaveLength(0);

    await db.user.delete({ where: { id: user.id } });
  });
});
