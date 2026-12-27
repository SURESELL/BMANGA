import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

const attemptSchema = z.object({
  answers: z.record(z.string(), z.string()), // questionId -> answerId
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { id: quizId } = await params;
  const userId = session.user.id!;

  const orgId = (session.user as { organizationId?: string }).organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const body = await req.json().catch(() => null);
  const parsed = attemptSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  // `select` et `include` ne peuvent pas être combinés sur la même relation
  // (questions) — Prisma rejette la requête (voir le même correctif sur
  // GET /api/quiz/[id]) : tout quiz contenant au moins une question aurait
  // fait échouer cette route avec une 500, empêchant toute soumission réelle
  // de quiz en production.
  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    include: {
      questions: {
        select: {
          id: true, points: true,
          answers: { where: { isCorrect: true }, select: { id: true } },
        },
      },
      module: { select: { course: { select: { organizationId: true, isPublic: true } } } },
    },
  });

  // Même faille de cloisonnement que GET /api/quiz/[id] : sans ce contrôle,
  // un compte d'une autre organisation pouvait soumettre une tentative sur le
  // quiz d'une organisation tierce (oracle de corrections, pollution d'un
  // certificat avec le titre d'une formation d'une autre organisation).
  if (!quiz || (quiz.module.course.organizationId !== orgId && !quiz.module.course.isPublic)) {
    return NextResponse.json({ error: "Quiz introuvable" }, { status: 404 });
  }

  // `maxAttempts` n'était jamais vérifié ici : sans ce contrôle, un
  // utilisateur pouvait soumettre une tentative indéfiniment malgré une
  // limite configurée sur le quiz — trouvaille Vercel "Restored quiz
  // submissions bypass configured attempt limits" (2026-12-27).
  if (quiz.maxAttempts !== null) {
    const attemptCount = await db.quizAttempt.count({ where: { quizId, userId } });
    if (attemptCount >= quiz.maxAttempts) {
      return NextResponse.json({ error: "Nombre maximal de tentatives atteint pour ce quiz." }, { status: 403 });
    }
  }

  // Calculate score
  const totalPoints = quiz.questions.reduce((sum, q) => sum + q.points, 0);
  let earnedPoints = 0;

  for (const question of quiz.questions) {
    const givenAnswerId = parsed.data.answers[question.id];
    const correctAnswerId = question.answers[0]?.id;
    if (givenAnswerId && correctAnswerId && givenAnswerId === correctAnswerId) {
      earnedPoints += question.points;
    }
  }

  const score = totalPoints > 0 ? (earnedPoints / totalPoints) * 100 : 0;
  const passed = score >= quiz.passingScore;

  const attempt = await db.quizAttempt.create({
    data: {
      quizId,
      userId,
      score,
      passed,
      completedAt: new Date(),
      answers: parsed.data.answers,
    },
  });

  // If passed and course is certifying, create certificate
  if (passed) {
    const trainingModule = await db.trainingModule.findFirst({
      where: { quizzes: { some: { id: quizId } } },
      include: { course: true },
    });

    if (trainingModule?.course.isCertifying) {
      // Check all modules completed
      const enrollment = await db.trainingEnrollment.findUnique({
        where: { userId_courseId: { userId, courseId: trainingModule.courseId } },
        include: { moduleProgress: true },
      });

      if (enrollment) {
        await db.trainingEnrollment.update({
          where: { id: enrollment.id },
          data: { score, passed },
        });

        // Check if all modules done -> issue certificate
        const allModules = await db.trainingModule.count({ where: { courseId: trainingModule.courseId } });
        const completedModules = enrollment.moduleProgress.filter((p) => p.completed).length;

        if (completedModules >= allModules - 1) {
          // Rien n'empêche de repasser un quiz déjà validé (aucune limite de
          // tentatives n'est appliquée) : sans ce garde-fou, chaque nouvelle
          // réussite émettait un certificat supplémentaire pour la même
          // formation — Certificate n'a aucune contrainte d'unicité sur
          // (userId, courseId).
          const alreadyCertified = await db.certificate.findFirst({
            where: { userId, courseId: trainingModule.courseId },
          });
          if (!alreadyCertified) {
            await db.certificate.create({
              data: {
                userId,
                courseId: trainingModule.courseId,
                title: trainingModule.course.title,
                score,
                issuedAt: new Date(),
              },
            });
          }
        }
      }
    }
  }

  return NextResponse.json({ score, passed, attemptId: attempt.id }, { status: 201 });
}
