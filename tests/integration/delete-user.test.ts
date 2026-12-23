import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { deleteOrganizationUser } from "@/lib/users";
import { generateUncommunicatedPasswordHash } from "@/lib/activation";

// Demande explicite de Bertrand : pouvoir supprimer un utilisateur tout en
// gardant la possibilité de réinviter plus tard la même adresse e-mail.
// Couvre le vrai risque : l'e-mail est @unique sur User, donc une suppression
// qui ne le libère pas ferait échouer toute réinvitation ultérieure.

const suffix = `test-${Date.now()}`;
let org: { id: string };
let admin: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Org ${suffix}`, slug: `org-${suffix}` } });
  admin = await db.user.create({
    data: {
      organizationId: org.id,
      email: `admin-${suffix}@exemple.fr`,
      name: "Admin",
      role: "ORG_ADMIN",
      passwordHash: await generateUncommunicatedPasswordHash(),
    },
  });
});

afterAll(async () => {
  await db.activationToken.deleteMany({ where: { user: { organizationId: org.id } } });
  await db.auditLog.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.delete({ where: { id: org.id } });
  await db.$disconnect();
});

describe("Suppression d'un utilisateur par un administrateur", () => {
  it("anonymise la ligne, révoque ses sessions/jetons, et libère son adresse e-mail", async () => {
    const email = `salarie-${suffix}@exemple.fr`;
    const target = await db.user.create({
      data: { organizationId: org.id, email, name: "Jean Dupont", role: "EMPLOYEE", passwordHash: "x" },
    });
    await db.session.create({
      data: { userId: target.id, sessionToken: `tok-${target.id}`, expires: new Date(Date.now() + 86400000) },
    });

    const result = await deleteOrganizationUser(admin.id, target.id, org.id);
    expect(result).toEqual({ ok: true });

    const reloaded = await db.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(reloaded.email).not.toBe(email);
    expect(reloaded.isActive).toBe(false);
    expect(reloaded.deletedAt).not.toBeNull();

    const sessions = await db.session.findMany({ where: { userId: target.id } });
    expect(sessions).toHaveLength(0);

    // Le point explicitement demandé : la même adresse peut être réutilisée
    // par une nouvelle invitation sans conflit d'unicité sur User.email.
    const reinvited = await db.user.create({
      data: { organizationId: org.id, email, name: "Jean Dupont (nouveau)", role: "EMPLOYEE", passwordHash: "y" },
    });
    expect(reinvited.email).toBe(email);

    await db.user.delete({ where: { id: reinvited.id } });
  });

  it("refuse qu'un administrateur se supprime lui-même depuis cet écran", async () => {
    const result = await deleteOrganizationUser(admin.id, admin.id, org.id);
    expect(result).toEqual({
      ok: false,
      status: 400,
      error: "Vous ne pouvez pas supprimer votre propre compte depuis cet écran. Utilisez vos paramètres de compte.",
    });
  });

  it("refuse de supprimer le dernier administrateur même quand un tiers agit", async () => {
    const otherAdmin = await db.user.create({
      data: { organizationId: org.id, email: `admin2-${suffix}@exemple.fr`, name: "Admin 2", role: "ORG_ADMIN", passwordHash: "z" },
    });

    // Avec deux admins, la suppression de l'un est permise...
    const firstDeletion = await deleteOrganizationUser(admin.id, otherAdmin.id, org.id);
    expect(firstDeletion).toEqual({ ok: true });

    // ...mais plus aucun admin ne peut être supprimé une fois qu'il ne reste que "admin".
    const secondAttempt = await deleteOrganizationUser(otherAdmin.id, admin.id, org.id);
    expect(secondAttempt).toEqual({
      ok: false,
      status: 400,
      error: "Impossible de supprimer le dernier administrateur de l'organisation. Désignez d'abord un autre administrateur.",
    });
  });

  it("renvoie 404 pour un utilisateur introuvable ou déjà supprimé", async () => {
    const result = await deleteOrganizationUser(admin.id, "inexistant", org.id);
    expect(result).toEqual({ ok: false, status: 404, error: "Utilisateur introuvable." });
  });
});
