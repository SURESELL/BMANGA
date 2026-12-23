import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Régression : POST /api/training/[id]/enroll ne filtrait auparavant par
// AUCUN organizationId ni catalogue public — n'importe quel compte
// authentifié, de n'importe quelle organisation, pouvait s'inscrire à la
// formation CONFIDENTIELLE d'une autre organisation en connaissant son
// identifiant. Corrigé avec la même convention que GET /api/training/[id]
// (OR organizationId / isPublic).

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST } from "@/app/api/training/[id]/enroll/route";

const suffix = `test-${Date.now()}`;
let orgA: { id: string };
let orgB: { id: string };
let userB: { id: string };
let privateCourse: { id: string };
let publicCourse: { id: string };

function setSession(user: SessionUser | null) {
  session.user = user;
}

async function call(courseId: string) {
  const req = new NextRequest(`http://localhost/api/training/${courseId}/enroll`, { method: "POST" });
  return POST(req, { params: Promise.resolve({ id: courseId }) });
}

beforeAll(async () => {
  orgA = await db.organization.create({ data: { name: `Enroll Org A ${suffix}`, slug: `enroll-org-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Enroll Org B ${suffix}`, slug: `enroll-org-b-${suffix}` } });

  userB = await db.user.create({
    data: { email: `enroll-user-b-${suffix}@preuvia.test`, organizationId: orgB.id, isActive: true, role: "EMPLOYEE" },
  });

  privateCourse = await db.trainingCourse.create({
    data: { organizationId: orgA.id, title: `Formation confidentielle ${suffix}`, isPublic: false },
  });
  publicCourse = await db.trainingCourse.create({
    data: { organizationId: null, title: `Formation publique ${suffix}`, isPublic: true },
  });
});

afterAll(async () => {
  await db.trainingEnrollment.deleteMany({ where: { userId: userB.id } });
  await db.trainingCourse.deleteMany({ where: { title: { contains: suffix } } });
  await db.user.deleteMany({ where: { id: userB.id } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.$disconnect();
});

describe("POST /api/training/[id]/enroll tenant isolation (IDOR regression)", () => {
  it("refuse l'inscription à la formation confidentielle d'une autre organisation", async () => {
    setSession({ id: userB.id, organizationId: orgB.id, role: "EMPLOYEE" });
    const res = await call(privateCourse.id);
    expect(res.status).toBe(404);
    const count = await db.trainingEnrollment.count({ where: { userId: userB.id, courseId: privateCourse.id } });
    expect(count).toBe(0);
  });

  it("autorise l'inscription au catalogue public depuis une autre organisation", async () => {
    setSession({ id: userB.id, organizationId: orgB.id, role: "EMPLOYEE" });
    const res = await call(publicCourse.id);
    expect(res.status).toBe(201);
  });
});
