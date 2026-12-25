import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// email est @unique globalement sur User (un compte = une seule
// organisation, voir deleteOrganizationUser qui libère l'e-mail en le
// renommant). POST /api/users/invite ne vérifiait l'existence que dans
// l'organisation de l'appelant (findFirst où organizationId = orgId) :
// inviter un e-mail déjà pris par une AUTRE organisation passait ce
// contrôle puis plantait sur la contrainte d'unicité à la création —
// admin/consultancy-workspaces et consultant/clients géraient déjà
// correctement ce cas (findUnique global, 409 "Un compte existe déjà avec
// cet e-mail."), users/invite était le seul des trois à ne pas le faire.

type SessionUser = { id: string; organizationId: string; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import * as usersInvite from "@/app/api/users/invite/route";

const suffix = `test-${Date.now()}`;
let orgA: { id: string };
let orgB: { id: string };
let orgAAdmin: { id: string };
let orgBExistingUser: { id: string; email: string };

beforeAll(async () => {
  orgA = await db.organization.create({ data: { name: `Invite Cross Org A ${suffix}`, slug: `invite-cross-org-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Invite Cross Org B ${suffix}`, slug: `invite-cross-org-b-${suffix}` } });
  orgAAdmin = await db.user.create({
    data: { organizationId: orgA.id, email: `admin-${suffix}@exemple.fr`, name: "Admin A", role: "ORG_ADMIN", passwordHash: "x" },
  });
  orgBExistingUser = await db.user.create({
    data: { organizationId: orgB.id, email: `shared-${suffix}@exemple.fr`, name: "Déjà chez B", role: "VIEWER", passwordHash: "x" },
  });
});

afterAll(async () => {
  await db.activationToken.deleteMany({ where: { userId: { in: [orgAAdmin.id, orgBExistingUser.id] } } });
  await db.auditLog.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.user.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.$disconnect();
});

function inviteRequest(body: unknown) {
  return new NextRequest("http://localhost/api/users/invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/users/invite : e-mail déjà pris par une autre organisation", () => {
  it("refuse avec un 409 clair au lieu de planter sur la contrainte d'unicité", async () => {
    session.user = { id: orgAAdmin.id, organizationId: orgA.id, role: "ORG_ADMIN" } satisfies SessionUser;

    const res = await usersInvite.POST(
      inviteRequest({ email: orgBExistingUser.email, name: "Tentative", role: "VIEWER", confirmed: true })
    );

    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe("Un compte existe déjà avec cet e-mail.");

    // Rien n'a été créé dans l'organisation A pour cet e-mail.
    const createdInA = await db.user.findFirst({ where: { organizationId: orgA.id, email: orgBExistingUser.email } });
    expect(createdInA).toBeNull();
  });
});
