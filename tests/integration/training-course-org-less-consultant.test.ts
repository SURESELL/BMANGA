import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Régression Vercel "Organization-less consultants can still modify shared
// training-catalogue courses" (2026-12-27). Les cours partagés du catalogue
// public sont créés avec `organizationId: null`. Un compte sans organisation
// (consultant, super admin — même valeur `null`) a le rôle CONSULTANT, qui
// passe le contrôle RBAC générique "training.update"/"delete" (hiérarchie de
// rôles, pas de notion de "propriétaire du catalogue partagé"). Le filtre
// `{ organizationId: orgId }` avec `orgId === null` matchait alors n'importe
// quel cours lui-même sans organisation — PATCH/DELETE pouvait donc modifier
// ou archiver le catalogue partagé sans aucune autorisation réelle dessus.

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { PATCH, DELETE, GET } from "@/app/api/training/[id]/route";
import { GET as list } from "@/app/api/training/route";

const suffix = `test-${Date.now()}`;
let consultant: { id: string };
let superAdmin: { id: string };
let sharedCourse: { id: string };

function setSession(user: SessionUser | null) {
  session.user = user;
}

function patchReq(body: unknown) {
  return new NextRequest("http://localhost/api", { method: "PATCH", body: JSON.stringify(body) });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

beforeAll(async () => {
  consultant = await db.user.create({
    data: { email: `consultant-${suffix}@preuvia.test`, organizationId: null, isActive: true, role: "CONSULTANT" },
  });
  superAdmin = await db.user.create({
    data: { email: `super-admin-${suffix}@preuvia.test`, organizationId: null, isActive: true, role: "SUPER_ADMIN" },
  });
  sharedCourse = await db.trainingCourse.create({
    data: { organizationId: null, title: `Catalogue partagé ${suffix}`, isPublic: true },
  });
});

afterAll(async () => {
  await db.trainingCourse.deleteMany({ where: { title: { contains: suffix } } });
  await db.user.deleteMany({ where: { id: { in: [consultant.id, superAdmin.id] } } });
  await db.$disconnect();
});

describe("Catalogue partagé (organizationId: null) et comptes sans organisation", () => {
  it("un consultant sans organisation ne peut pas modifier un cours du catalogue partagé", async () => {
    setSession({ id: consultant.id, organizationId: null, role: "CONSULTANT" });
    const res = await PATCH(patchReq({ title: "Détourné" }), ctx(sharedCourse.id));
    expect(res.status).toBe(400);
    expect(await db.trainingCourse.findUnique({ where: { id: sharedCourse.id } })).toMatchObject({
      title: `Catalogue partagé ${suffix}`,
    });
  });

  it("un super admin sans organisation ne peut pas archiver un cours du catalogue partagé", async () => {
    // training.delete exige ORG_ADMIN : un CONSULTANT est déjà bloqué par le
    // RBAC avant même d'atteindre le filtre d'organisation. SUPER_ADMIN, lui
    // aussi sans organisation, passe ce premier contrôle et expose le défaut.
    setSession({ id: superAdmin.id, organizationId: null, role: "SUPER_ADMIN" });
    const res = await DELETE(new NextRequest("http://localhost/api", { method: "DELETE" }), ctx(sharedCourse.id));
    expect(res.status).toBe(400);
    expect(await db.trainingCourse.findUnique({ where: { id: sharedCourse.id } })).toMatchObject({ status: "DRAFT" });
  });

  it("un consultant sans organisation peut tout de même consulter le catalogue partagé", async () => {
    setSession({ id: consultant.id, organizationId: null, role: "CONSULTANT" });
    const res = await GET(new NextRequest("http://localhost/api"), ctx(sharedCourse.id));
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe(sharedCourse.id);
  });

  it("la liste du catalogue « de mon organisation » est refusée sans organisation, le catalogue public reste accessible", async () => {
    setSession({ id: consultant.id, organizationId: null, role: "CONSULTANT" });
    const own = await list(new NextRequest("http://localhost/api/training"));
    expect(own.status).toBe(400);

    const pub = await list(new NextRequest("http://localhost/api/training?public=true"));
    expect(pub.status).toBe(200);
    const ids = (await pub.json()).map((c: { id: string }) => c.id);
    expect(ids).toContain(sharedCourse.id);
  });
});
