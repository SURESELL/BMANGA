import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrderedQuestions, serializeForLearner } from "@/lib/academy/quiz-engine";

/**
 * Démarre ou reprend une tentative à correction immédiate (une question à la
 * fois, résultat explicite après chaque réponse — remplace le flux "tout à
 * la fin" de POST /api/quiz/[id]/attempt pour les quiz PREUVIA Academy).
 * Idempotent : un appel répété sur une tentative déjà en cours la reprend
 * exactement là où elle en était ("Reprendre exactement ici"), sans en
 * créer une seconde.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const { id: quizId } = await params;
  const userId = session.user.id!;

  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    include: { module: { select: { course: { select: { organizationId: true, isPublic: true } } } } },
  });
  if (!quiz || (quiz.module.course.organizationId !== orgId && !quiz.module.course.isPublic)) {
    return NextResponse.json({ error: "Quiz introuvable" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const enrollmentId: string | undefined = typeof body?.enrollmentId === "string" ? body.enrollmentId : undefined;

  // Reprend la tentative en cours s'il y en a une, plutôt que d'en créer une
  // nouvelle à chaque rechargement de page.
  const existing = await db.quizAttempt.findFirst({
    where: { quizId, userId, status: "IN_PROGRESS" },
    orderBy: { startedAt: "desc" },
  });

  if (existing) {
    const questions = await getOrderedQuestions(quizId);
    const current = questions[existing.resumeQuestionIndex];
    return NextResponse.json({
      attemptId: existing.id,
      status: existing.status,
      totalQuestions: questions.length,
      resumeQuestionIndex: existing.resumeQuestionIndex,
      question: current ? serializeForLearner(current) : null,
    });
  }

  if (quiz.maxAttempts !== null) {
    const attemptCount = await db.quizAttempt.count({ where: { quizId, userId, status: "COMPLETED" } });
    if (attemptCount >= quiz.maxAttempts) {
      return NextResponse.json({ error: "Nombre maximal de tentatives atteint pour ce quiz." }, { status: 403 });
    }
  }

  const questions = await getOrderedQuestions(quizId);
  if (questions.length === 0) {
    return NextResponse.json({ error: "Ce quiz ne contient aucune question." }, { status: 409 });
  }

  const attempt = await db.quizAttempt.create({
    data: { quizId, userId, enrollmentId: enrollmentId ?? null, status: "IN_PROGRESS" },
  });

  return NextResponse.json({
    attemptId: attempt.id,
    status: attempt.status,
    totalQuestions: questions.length,
    resumeQuestionIndex: 0,
    question: serializeForLearner(questions[0]),
  }, { status: 201 });
}
