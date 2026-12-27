import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Évaluation des compétences C1-C5 (PREUVIA_Claude_Code_5_0.md §4) : même
// principe que la validation d'habilitation (/api/worker-skills/[id]/validate)
// — le déclarant ne peut pas s'auto-évaluer, et chaque évaluation est une
// ligne immuable (jamais une réécriture de l'historique).

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST as evaluate, GET as getEvaluation } from "@/app/api/training/enrollments/[enrollmentId]/competencies/[competencyId]/evaluate/route";

const suffix = `test-comp-${Date.now()}`;
let org: { id: string };
let learner: { id: string };
let manager: { id: string };
let enrollmentId: string;
let competencyId: string;

function setSession(u: SessionUser | null) {
  session.user = u;
}

async function callEvaluate(status: string) {
  const req = new NextRequest("http://localhost/evaluate", { method: "POST", body: JSON.stringify({ status }) });
  return evaluate(req, { params: Promise.resolve({ enrollmentId, competencyId }) });
}

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Comp Org ${suffix}`, slug: `comp-org-${suffix}` } });
  learner = await db.user.create({
    data: { email: `comp-learner-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE" },
  });
  manager = await db.user.create({
    data: { email: `comp-manager-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "SITE_MANAGER" },
  });

  const course = await db.trainingCourse.create({
    data: { organizationId: org.id, code: `FOR-COMP-TEST-${suffix}`, version: "1.0", title: `Cours compétences ${suffix}` },
  });
  const competency = await db.academyCompetency.create({ data: { courseId: course.id, code: "C1", label: "Compétence test" } });
  competencyId = competency.id;

  const enrollment = await db.trainingEnrollment.create({ data: { userId: learner.id, courseId: course.id } });
  enrollmentId = enrollment.id;
});

afterAll(async () => {
  await db.certificate.deleteMany({ where: { enrollmentId } });
  await db.academyCompetencyEvaluation.deleteMany({ where: { enrollmentId } });
  await db.trainingEnrollment.deleteMany({ where: { id: enrollmentId } });
  await db.academyCompetency.deleteMany({ where: { id: competencyId } });
  await db.trainingCourse.deleteMany({ where: { code: { contains: suffix } } });
  await db.user.deleteMany({ where: { id: { in: [learner.id, manager.id] } } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("POST .../competencies/[id]/evaluate", () => {
  it("refuse que l'apprenant s'auto-évalue", async () => {
    setSession({ id: learner.id, organizationId: org.id, role: "EMPLOYEE" });
    const res = await callEvaluate("ACQUIRED");
    expect(res.status).toBe(403);
  });

  it("refuse un rôle sans droit de validation", async () => {
    const employee = await db.user.create({
      data: { email: `comp-emp2-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE" },
    });
    setSession({ id: employee.id, organizationId: org.id, role: "EMPLOYEE" });
    const res = await callEvaluate("ACQUIRED");
    expect(res.status).toBe(403);
    await db.user.delete({ where: { id: employee.id } });
  });

  it("autorise un manager distinct à évaluer et enregistre une ligne immuable", async () => {
    setSession({ id: manager.id, organizationId: org.id, role: "SITE_MANAGER" });
    const res = await callEvaluate("TO_REDO");
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.status).toBe("TO_REDO");
    expect(body.evaluatorId).toBe(manager.id);
  });

  it("une seconde évaluation crée une nouvelle ligne plutôt que d'écraser la précédente", async () => {
    await callEvaluate("ACQUIRED");
    const count = await db.academyCompetencyEvaluation.count({ where: { enrollmentId, competencyId } });
    expect(count).toBe(2);

    const req = new NextRequest("http://localhost/evaluate");
    const res = await getEvaluation(req, { params: Promise.resolve({ enrollmentId, competencyId }) });
    const body = await res.json();
    expect(body.current.status).toBe("ACQUIRED");
    expect(body.history).toHaveLength(2);
  });
});
