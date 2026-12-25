import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// L'unicité réelle de TrainingEnrollment porte sur (userId, courseId), pas
// sur la session (voir prisma/schema.prisma, @@unique([userId, courseId])) :
// un même apprenant n'a qu'une seule ligne d'inscription par formation,
// quelle que soit la session. POST /api/training/[id]/sessions/[sessionId]
// /enrollments ne vérifiait l'existence que par (sessionId, userId) — un
// apprenant déjà inscrit à la formation (auto-inscription via /enroll, ou
// une autre session de la même formation) passait ce contrôle sans
// problème, puis faisait planter le create() plus bas sur la contrainte
// d'unicité réelle (userId_courseId).

type SessionUser = { id: string; organizationId: string; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST } from "@/app/api/training/[id]/sessions/[sessionId]/enrollments/route";

const suffix = `test-${Date.now()}`;
let org: { id: string };
let orgAdmin: { id: string };
let learner: { id: string };
let course: { id: string };
let sessionA: { id: string };
let sessionB: { id: string };

function enrollRequest(body: unknown) {
  return new NextRequest("http://localhost/api/training/x/sessions/y/enrollments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Enroll Dup ${suffix}`, slug: `enroll-dup-${suffix}` } });
  orgAdmin = await db.user.create({
    data: { organizationId: org.id, email: `admin-${suffix}@exemple.fr`, name: "Admin", role: "ORG_ADMIN", passwordHash: "x" },
  });
  learner = await db.user.create({
    data: { organizationId: org.id, email: `learner-${suffix}@exemple.fr`, name: "Apprenant", role: "EMPLOYEE", passwordHash: "x" },
  });
  course = await db.trainingCourse.create({ data: { organizationId: org.id, title: `Cours ${suffix}` } });
  sessionA = await db.trainingSession.create({
    data: { organizationId: org.id, courseId: course.id, startDate: new Date(), endDate: new Date(Date.now() + 86400000) },
  });
  sessionB = await db.trainingSession.create({
    data: { organizationId: org.id, courseId: course.id, startDate: new Date(), endDate: new Date(Date.now() + 86400000) },
  });

  // Simule une auto-inscription préalable à la formation, sans session
  // précise (comme le fait POST /api/training/[id]/enroll).
  await db.trainingEnrollment.create({ data: { userId: learner.id, courseId: course.id, progress: 0 } });
});

afterAll(async () => {
  await db.trainingEnrollment.deleteMany({ where: { userId: learner.id } });
  await db.trainingSession.deleteMany({ where: { id: { in: [sessionA.id, sessionB.id] } } });
  await db.trainingCourse.deleteMany({ where: { id: course.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.delete({ where: { id: org.id } });
  await db.$disconnect();
});

describe("POST /api/training/[id]/sessions/[sessionId]/enrollments : déjà inscrit à la formation via une autre voie", () => {
  it("refuse avec un 409 clair au lieu de planter sur la contrainte d'unicité (userId, courseId)", async () => {
    session.user = { id: orgAdmin.id, organizationId: org.id, role: "ORG_ADMIN" } satisfies SessionUser;

    const res = await POST(enrollRequest({ learnerId: learner.id }), {
      params: Promise.resolve({ id: course.id, sessionId: sessionA.id }),
    });

    expect(res.status).toBe(409);

    // Toujours une seule ligne d'inscription pour ce couple (apprenant, cours).
    const count = await db.trainingEnrollment.count({ where: { userId: learner.id, courseId: course.id } });
    expect(count).toBe(1);
  });

  it("refuse aussi pour une deuxième session différente de la même formation", async () => {
    session.user = { id: orgAdmin.id, organizationId: org.id, role: "ORG_ADMIN" } satisfies SessionUser;

    const res = await POST(enrollRequest({ learnerId: learner.id }), {
      params: Promise.resolve({ id: course.id, sessionId: sessionB.id }),
    });

    expect(res.status).toBe(409);
  });
});
