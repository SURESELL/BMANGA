import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrderedQuestions, serializeForLearner, revealResult, computeAttemptScore } from "@/lib/academy/quiz-engine";
import { markChapterCompletedByQuiz } from "@/lib/academy/progression";
import { checkAndIssueCertificates } from "@/lib/academy/certificate-triggers";

const bodySchema = z.object({
  questionId: z.string().min(1),
  answerId: z.string().min(1),
});

/**
 * Valide UNE réponse et rend immédiatement un résultat explicite
 * (PREUVIA_Claude_Code_5_0.md §4 : "enregistrer côté serveur puis rendre
 * immédiatement un résultat explicite"). Le premier choix reste verrouillé :
 * un rejeu de la même requête (reconnexion) renvoie le même résultat sans
 * double-score, grâce à la contrainte unique (attemptId, questionId).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; attemptId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { id: quizId, attemptId } = await params;
  const userId = session.user.id!;

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const attempt = await db.quizAttempt.findUnique({ where: { id: attemptId } });
  // L'appartenance de la tentative à l'utilisateur ET au quiz de l'URL est
  // vérifiée explicitement : sans cela, un utilisateur pourrait deviner
  // l'identifiant d'une tentative d'un autre compte et y répondre à sa place.
  if (!attempt || attempt.userId !== userId || attempt.quizId !== quizId) {
    return NextResponse.json({ error: "Tentative introuvable" }, { status: 404 });
  }

  const questions = await getOrderedQuestions(quizId);
  const targetQuestion = questions.find((q) => q.id === parsed.data.questionId);
  if (!targetQuestion) return NextResponse.json({ error: "Question introuvable pour ce quiz." }, { status: 400 });
  const targetIndex = questions.findIndex((q) => q.id === parsed.data.questionId);

  // Rejeu idempotent : cherché par questionId, indépendamment de l'endroit où
  // en est rendue la tentative — une requête retransmise après coupure réseau
  // doit renvoyer le résultat déjà verrouillé, même si le serveur a déjà fait
  // avancer `resumeQuestionIndex` entre-temps (mission §4 : "rejouer la
  // requête une seule fois sans double score").
  const existingEvent = await db.quizAnswerEvent.findUnique({
    where: { attemptId_questionId: { attemptId, questionId: targetQuestion.id } },
  });

  if (!existingEvent) {
    if (attempt.status === "COMPLETED") {
      return NextResponse.json({ error: "Cette tentative est déjà terminée." }, { status: 409 });
    }
    const currentQuestion = questions[attempt.resumeQuestionIndex];
    // On ne peut répondre pour la première fois qu'à la question courante,
    // jamais sauter ni revenir en arrière sur une question déjà verrouillée
    // (mission §4 : "le premier choix reste verrouillé, aucune indication
    // sur les suivantes").
    if (!currentQuestion || targetQuestion.id !== currentQuestion.id) {
      return NextResponse.json({ error: "Cette question n'est pas la question en cours." }, { status: 409 });
    }
  }

  let chosenAnswerId = existingEvent?.answerId;
  if (!existingEvent) {
    const chosenAnswer = targetQuestion.answers.find((a) => a.id === parsed.data.answerId);
    if (!chosenAnswer) return NextResponse.json({ error: "Option de réponse invalide." }, { status: 400 });
    chosenAnswerId = chosenAnswer.id;
    await db.quizAnswerEvent.create({
      data: { attemptId, questionId: targetQuestion.id, answerId: chosenAnswer.id, isCorrect: chosenAnswer.isCorrect },
    });
  }

  const result = revealResult(targetQuestion, chosenAnswerId!);

  const nextIndex = targetIndex + 1;
  const isLast = nextIndex >= questions.length;

  if (isLast) {
    const quiz = await db.quiz.findUniqueOrThrow({ where: { id: quizId }, select: { passingScore: true } });
    let score: number;
    let passed: boolean;
    if (existingEvent) {
      const current = await db.quizAttempt.findUniqueOrThrow({ where: { id: attemptId } });
      score = current.score ?? (await computeAttemptScore(attemptId));
      passed = current.passed ?? score >= quiz.passingScore;
    } else {
      score = await computeAttemptScore(attemptId);
      passed = score >= quiz.passingScore;
      await db.quizAttempt.update({
        where: { id: attemptId },
        data: { status: "COMPLETED", resumeQuestionIndex: nextIndex, completedAt: new Date(), score, passed },
      });

      // Une tentative FORMATIVE/MODULE_COMMON terminée fait avancer le
      // chapitre lié à COMPLETED (mission §4 : "une soumission réelle peut
      // terminer l'activité, son évaluation reste distincte") — l'épreuve
      // FINAL ne pilote jamais la progression d'un chapitre, seulement la
      // validation globale du parcours.
      if (attempt.enrollmentId) {
        const quizWithChapter = await db.quiz.findUnique({ where: { id: quizId }, select: { chapterId: true, kind: true } });
        if (quizWithChapter?.chapterId && quizWithChapter.kind !== "FINAL") {
          await markChapterCompletedByQuiz(attempt.enrollmentId, quizWithChapter.chapterId);
        }
        // Chaque tentative terminée (y compris l'épreuve finale) peut faire
        // franchir un seuil de certification — module complété ou
        // formation entièrement validée.
        await checkAndIssueCertificates(attempt.enrollmentId);
      }
    }
    return NextResponse.json({ ...result, attemptStatus: "COMPLETED", score, passed, nextQuestion: null });
  }

  if (!existingEvent) {
    await db.quizAttempt.update({ where: { id: attemptId }, data: { resumeQuestionIndex: nextIndex } });
  }

  return NextResponse.json({
    ...result,
    attemptStatus: "IN_PROGRESS",
    score: null,
    passed: null,
    nextQuestion: serializeForLearner(questions[nextIndex]),
  });
}
