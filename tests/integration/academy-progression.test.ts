import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Progression à 3 niveaux (PREUVIA_Claude_Code_5_0.md §4) : somme pondérée
// des poids chapitre (durée prévue), jamais une moyenne naïve de
// pourcentages, et jamais 100 % avant la dernière obligation.

type SessionUser = { id: string; organizationId?: string | null; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST as viewChapter } from "@/app/api/training/enrollments/[enrollmentId]/chapters/[chapterId]/view/route";
import { GET as getProgress } from "@/app/api/training/enrollments/[enrollmentId]/progress/route";
import { POST as startAttempt } from "@/app/api/quiz/[id]/attempt/start/route";
import { POST as answer } from "@/app/api/quiz/[id]/attempt/[attemptId]/answer/route";

const suffix = `test-prog-${Date.now()}`;
let org: { id: string };
let user: { id: string };
let courseId: string;
let enrollmentId: string;
let chapterNoQuizId: string; // poids 10
let chapterWithQuizId: string; // poids 20, 1 question
let quizId: string;
let questionId: string;
let goodAnswerId: string;

function setSession(u: SessionUser | null) {
  session.user = u;
}

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Prog Org ${suffix}`, slug: `prog-org-${suffix}` } });
  user = await db.user.create({
    data: { email: `prog-user-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE" },
  });

  const course = await db.trainingCourse.create({
    data: { organizationId: org.id, code: `FOR-PROG-TEST-${suffix}`, version: "1.0", title: `Cours progression ${suffix}` },
  });
  courseId = course.id;
  const trainingModule = await db.trainingModule.create({ data: { courseId, code: "M01", title: "Module 1", order: 1 } });

  const chapterNoQuiz = await db.trainingChapter.create({
    data: { moduleId: trainingModule.id, code: "M01C1", title: "Chapitre sans quiz", order: 1, minutesProposed: [10], content: "Texte." },
  });
  chapterNoQuizId = chapterNoQuiz.id;

  const chapterWithQuiz = await db.trainingChapter.create({
    data: { moduleId: trainingModule.id, code: "M01C2", title: "Chapitre avec quiz", order: 2, minutesProposed: [20], content: "Texte." },
  });
  chapterWithQuizId = chapterWithQuiz.id;

  const quiz = await db.quiz.create({
    data: {
      moduleId: trainingModule.id,
      chapterId: chapterWithQuiz.id,
      code: `FOR-PROG-TEST-${suffix}-SEQ-01`,
      kind: "FORMATIVE",
      title: "Séquence 1",
      questions: {
        create: [{ text: "Q1 ?", order: 0, answers: { create: [{ text: "Bonne", isCorrect: true, order: 0 }, { text: "Mauvaise", isCorrect: false, order: 1 }] } }],
      },
    },
    include: { questions: { include: { answers: true } } },
  });
  quizId = quiz.id;
  questionId = quiz.questions[0].id;
  goodAnswerId = quiz.questions[0].answers.find((a) => a.isCorrect)!.id;

  const enrollment = await db.trainingEnrollment.create({ data: { userId: user.id, courseId } });
  enrollmentId = enrollment.id;
});

afterAll(async () => {
  await db.certificate.deleteMany({ where: { enrollmentId } });
  await db.quizAnswerEvent.deleteMany({ where: { attempt: { quizId } } });
  await db.quizAttempt.deleteMany({ where: { quizId } });
  await db.trainingChapterProgress.deleteMany({ where: { enrollmentId } });
  await db.answer.deleteMany({ where: { question: { quizId } } });
  await db.question.deleteMany({ where: { quizId } });
  await db.quiz.deleteMany({ where: { id: quizId } });
  await db.trainingEnrollment.deleteMany({ where: { id: enrollmentId } });
  await db.trainingChapter.deleteMany({ where: { moduleId: { in: await db.trainingModule.findMany({ where: { courseId }, select: { id: true } }).then((ms) => ms.map((m) => m.id)) } } });
  await db.trainingModule.deleteMany({ where: { courseId } });
  await db.trainingCourse.deleteMany({ where: { id: courseId } });
  await db.user.deleteMany({ where: { id: user.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("progression à 3 niveaux", () => {
  it("un chapitre sans quiz est acquis dès sa consultation", async () => {
    setSession({ id: user.id, organizationId: org.id, role: "EMPLOYEE" });
    const req = new NextRequest("http://localhost/view", { method: "POST" });
    const res = await viewChapter(req, { params: Promise.resolve({ enrollmentId, chapterId: chapterNoQuizId }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("COMPLETED");
  });

  it("le pourcentage global reflète une somme pondérée, pas une moyenne naïve (10/30 = 33 %)", async () => {
    const req = new NextRequest("http://localhost/progress");
    const res = await getProgress(req, { params: Promise.resolve({ enrollmentId }) });
    const body = await res.json();
    // chapitre 1 (poids 10) acquis, chapitre 2 (poids 20) non commencé -> 10/30
    expect(body.pct).toBe(33);
    expect(body.weightSum).toBe(30);
    expect(body.earnedSum).toBe(10);
  });

  it("un chapitre avec quiz passe 'en cours' à la consultation, pas acquis", async () => {
    const req = new NextRequest("http://localhost/view", { method: "POST" });
    const res = await viewChapter(req, { params: Promise.resolve({ enrollmentId, chapterId: chapterWithQuizId }) });
    const body = await res.json();
    expect(body.status).toBe("IN_PROGRESS");
  });

  it("terminer le quiz lié fait passer le chapitre à COMPLETED et le cours à 100 %", async () => {
    const startReq = new NextRequest("http://localhost/start", { method: "POST", body: JSON.stringify({ enrollmentId }) });
    const startRes = await startAttempt(startReq, { params: Promise.resolve({ id: quizId }) });
    const { attemptId } = await startRes.json();

    const answerReq = new NextRequest("http://localhost/answer", {
      method: "POST",
      body: JSON.stringify({ questionId, answerId: goodAnswerId }),
    });
    const answerRes = await answer(answerReq, { params: Promise.resolve({ id: quizId, attemptId }) });
    expect(answerRes.status).toBe(200);
    const answerBody = await answerRes.json();
    expect(answerBody.attemptStatus).toBe("COMPLETED");

    const progressReq = new NextRequest("http://localhost/progress");
    const progressRes = await getProgress(progressReq, { params: Promise.resolve({ enrollmentId }) });
    const progressBody = await progressRes.json();
    expect(progressBody.pct).toBe(100);
  });

  it("refuse de faire avancer la progression d'un autre apprenant", async () => {
    const other = await db.user.create({
      data: { email: `prog-other-${suffix}@preuvia.test`, organizationId: org.id, isActive: true, role: "EMPLOYEE" },
    });
    setSession({ id: other.id, organizationId: org.id, role: "EMPLOYEE" });
    const req = new NextRequest("http://localhost/view", { method: "POST" });
    const res = await viewChapter(req, { params: Promise.resolve({ enrollmentId, chapterId: chapterNoQuizId }) });
    expect(res.status).toBe(404);
    await db.user.delete({ where: { id: other.id } });
  });
});
