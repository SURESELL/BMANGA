import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Régression : rien n'empêche de repasser un quiz déjà validé (aucune
// limite de tentatives n'est appliquée côté serveur ni côté UI), et
// Certificate n'a aucune contrainte d'unicité sur (userId, courseId).
// Avant ce correctif, chaque nouvelle réussite d'un quiz certifiant émettait
// un certificat supplémentaire pour la même formation au même apprenant.

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST as attempt } from "@/app/api/quiz/[id]/attempt/route";

const suffix = `test-${Date.now()}`;
let org: { id: string };
let learner: { id: string };
let quizId: string;
let questionId: string;
let correctAnswerId: string;
let courseId: string;

function setSession(user: SessionUser | null) {
  session.user = user;
}

async function callAttempt(id: string, answers: Record<string, string>) {
  const req = new NextRequest(`http://localhost/api/quiz/${id}/attempt`, {
    method: "POST",
    body: JSON.stringify({ answers }),
  });
  return attempt(req, { params: Promise.resolve({ id }) });
}

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Cert Dup Org ${suffix}`, slug: `cert-dup-org-${suffix}` } });
  learner = await db.user.create({
    data: { email: `learner-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE" },
  });

  const course = await db.trainingCourse.create({
    data: { organizationId: org.id, title: `Formation certifiante ${suffix}`, isCertifying: true },
  });
  courseId = course.id;
  const trainingModule = await db.trainingModule.create({
    data: { courseId: course.id, title: `Module ${suffix}` },
  });
  const quiz = await db.quiz.create({
    data: {
      moduleId: trainingModule.id,
      title: `Quiz certifiant ${suffix}`,
      passingScore: 50,
      questions: {
        create: [{
          text: "Question ?",
          type: "SINGLE_CHOICE",
          order: 0,
          points: 1,
          answers: { create: [{ text: "Bonne réponse", isCorrect: true, order: 0 }] },
        }],
      },
    },
    include: { questions: { include: { answers: true } } },
  });
  quizId = quiz.id;
  questionId = quiz.questions[0].id;
  correctAnswerId = quiz.questions[0].answers[0].id;

  await db.trainingEnrollment.create({ data: { userId: learner.id, courseId: course.id, progress: 0 } });
});

afterAll(async () => {
  await db.certificate.deleteMany({ where: { userId: learner.id } });
  await db.quizAttempt.deleteMany({ where: { quiz: { title: { contains: suffix } } } });
  await db.answer.deleteMany({ where: { question: { quiz: { title: { contains: suffix } } } } });
  await db.question.deleteMany({ where: { quiz: { title: { contains: suffix } } } });
  await db.quiz.deleteMany({ where: { title: { contains: suffix } } });
  await db.trainingEnrollment.deleteMany({ where: { userId: learner.id } });
  await db.trainingModule.deleteMany({ where: { title: { contains: suffix } } });
  await db.trainingCourse.deleteMany({ where: { id: courseId } });
  await db.user.deleteMany({ where: { id: learner.id } });
  await db.organization.delete({ where: { id: org.id } });
  await db.$disconnect();
});

describe("POST /api/quiz/[id]/attempt : repasser un quiz certifiant déjà validé", () => {
  it("n'émet qu'un seul certificat, même en réussissant le même quiz plusieurs fois", async () => {
    setSession({ id: learner.id, organizationId: org.id, role: "EMPLOYEE" });

    const first = await callAttempt(quizId, { [questionId]: correctAnswerId });
    expect(first.status).toBe(201);
    expect((await first.json()).passed).toBe(true);

    const second = await callAttempt(quizId, { [questionId]: correctAnswerId });
    expect(second.status).toBe(201);
    expect((await second.json()).passed).toBe(true);

    const third = await callAttempt(quizId, { [questionId]: correctAnswerId });
    expect(third.status).toBe(201);

    const certificates = await db.certificate.findMany({ where: { userId: learner.id, courseId } });
    expect(certificates).toHaveLength(1);

    // Les tentatives, elles, sont bien toutes enregistrées (aucune limite
    // n'est appliquée) — seule l'émission du certificat est dédupliquée.
    const attempts = await db.quizAttempt.count({ where: { quizId, userId: learner.id } });
    expect(attempts).toBe(3);
  });
});
