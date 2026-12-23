import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Régression : GET /api/quiz/[id] ne filtrait auparavant par AUCUN
// organizationId — le quiz n'a pas de champ direct, seulement via
// module -> course.organizationId. N'importe quel compte authentifié,
// de n'importe quelle organisation, pouvait donc lire le contenu (questions,
// libellés de réponses) du quiz d'une autre organisation en connaissant son
// identifiant. Corrigé en vérifiant quiz.module.course.organizationId,
// avec l'exception du catalogue public (isPublic), même convention que
// GET /api/training/[id].

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { GET } from "@/app/api/quiz/[id]/route";
import { POST as attempt } from "@/app/api/quiz/[id]/attempt/route";

const suffix = `test-${Date.now()}`;
let orgA: { id: string };
let orgB: { id: string };
let userA: { id: string };
let userB: { id: string };
let privateQuiz: { id: string };
let publicQuiz: { id: string };
let privateQuestionId: string;
let privateAnswerId: string;

function setSession(user: SessionUser | null) {
  session.user = user;
}

async function call(id: string) {
  const req = new NextRequest(`http://localhost/api/quiz/${id}`);
  return GET(req, { params: Promise.resolve({ id }) });
}

async function callAttempt(id: string, answers: Record<string, string>) {
  const req = new NextRequest(`http://localhost/api/quiz/${id}/attempt`, {
    method: "POST",
    body: JSON.stringify({ answers }),
  });
  return attempt(req, { params: Promise.resolve({ id }) });
}

beforeAll(async () => {
  orgA = await db.organization.create({ data: { name: `Quiz Org A ${suffix}`, slug: `quiz-org-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Quiz Org B ${suffix}`, slug: `quiz-org-b-${suffix}` } });

  userA = await db.user.create({
    data: { email: `quiz-user-a-${suffix}@preuvia.test`, organizationId: orgA.id, isActive: true, role: "EMPLOYEE" },
  });
  userB = await db.user.create({
    data: { email: `quiz-user-b-${suffix}@preuvia.test`, organizationId: orgB.id, isActive: true, role: "EMPLOYEE" },
  });

  const privateCourse = await db.trainingCourse.create({
    data: { organizationId: orgA.id, title: `Cours confidentiel ${suffix}`, isPublic: false },
  });
  const privateModule = await db.trainingModule.create({
    data: { courseId: privateCourse.id, title: `Module confidentiel ${suffix}` },
  });
  const createdPrivateQuiz = await db.quiz.create({
    data: {
      moduleId: privateModule.id,
      title: `Quiz confidentiel ${suffix}`,
      passingScore: 50,
      questions: {
        create: [{
          text: "Question secrète ?",
          type: "SINGLE_CHOICE",
          order: 0,
          points: 1,
          answers: { create: [{ text: "Bonne réponse", isCorrect: true, order: 0 }] },
        }],
      },
    },
    include: { questions: { include: { answers: true } } },
  });
  privateQuiz = createdPrivateQuiz;
  privateQuestionId = createdPrivateQuiz.questions[0].id;
  privateAnswerId = createdPrivateQuiz.questions[0].answers[0].id;

  const publicCourse = await db.trainingCourse.create({
    data: { organizationId: null, title: `Cours public ${suffix}`, isPublic: true },
  });
  const publicModule = await db.trainingModule.create({
    data: { courseId: publicCourse.id, title: `Module public ${suffix}` },
  });
  publicQuiz = await db.quiz.create({
    data: {
      moduleId: publicModule.id,
      title: `Quiz public ${suffix}`,
      questions: { create: [{ text: "Question publique ?", type: "SINGLE_CHOICE", order: 0 }] },
    },
  });
});

afterAll(async () => {
  await db.quizAttempt.deleteMany({ where: { quiz: { title: { contains: suffix } } } });
  await db.answer.deleteMany({ where: { question: { quiz: { title: { contains: suffix } } } } });
  await db.question.deleteMany({ where: { quiz: { title: { contains: suffix } } } });
  await db.quiz.deleteMany({ where: { title: { contains: suffix } } });
  await db.trainingModule.deleteMany({ where: { title: { contains: suffix } } });
  await db.trainingCourse.deleteMany({ where: { title: { contains: suffix } } });
  await db.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.$disconnect();
});

describe("GET /api/quiz/[id] tenant isolation (IDOR regression)", () => {
  it("refuse l'accès sans session", async () => {
    setSession(null);
    const res = await call(privateQuiz.id);
    expect(res.status).toBe(401);
  });

  it("autorise l'organisation propriétaire du quiz", async () => {
    setSession({ id: userA.id, organizationId: orgA.id, role: "EMPLOYEE" });
    const res = await call(privateQuiz.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.title).toContain("confidentiel");
  });

  it("refuse une autre organisation (même en connaissant l'identifiant)", async () => {
    setSession({ id: userB.id, organizationId: orgB.id, role: "EMPLOYEE" });
    const res = await call(privateQuiz.id);
    expect(res.status).toBe(404);
  });

  it("autorise le catalogue public à toute organisation", async () => {
    setSession({ id: userB.id, organizationId: orgB.id, role: "EMPLOYEE" });
    const res = await call(publicQuiz.id);
    expect(res.status).toBe(200);
  });

  it("refuse un compte sans organisation", async () => {
    setSession({ id: userA.id, organizationId: null, role: "EMPLOYEE" });
    const res = await call(privateQuiz.id);
    expect(res.status).toBe(400);
  });
});

describe("POST /api/quiz/[id]/attempt tenant isolation + requête Prisma valide (régression)", () => {
  it("accepte une soumission réelle sans planter (conflit include/select corrigé)", async () => {
    setSession({ id: userA.id, organizationId: orgA.id, role: "EMPLOYEE" });
    const res = await callAttempt(privateQuiz.id, { [privateQuestionId]: privateAnswerId });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.score).toBe(100);
    expect(body.passed).toBe(true);
  });

  it("refuse la soumission d'un quiz d'une autre organisation", async () => {
    setSession({ id: userB.id, organizationId: orgB.id, role: "EMPLOYEE" });
    const res = await callAttempt(privateQuiz.id, { [privateQuestionId]: privateAnswerId });
    expect(res.status).toBe(404);
  });

  it("refuse un compte sans organisation", async () => {
    setSession({ id: userA.id, organizationId: null, role: "EMPLOYEE" });
    const res = await callAttempt(privateQuiz.id, { [privateQuestionId]: privateAnswerId });
    expect(res.status).toBe(400);
  });
});
