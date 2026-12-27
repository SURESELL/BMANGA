import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { markChapterViewed } from "@/lib/academy/progression";
import { getOrderedQuestions, serializeForLearner } from "@/lib/academy/quiz-engine";
import { QuizChapterPlayer } from "./QuizChapterPlayer";

/**
 * Lecteur de chapitre PREUVIA Academy (PREUVIA_Claude_Code_5_0.md §4) :
 * contenu intégral (tome 02, jamais résumé), activité/preuve attendue
 * (tome 03), puis le quiz à correction immédiate lié s'il y en a un. La
 * consultation fait avancer la progression de niveau "chapitre" dès l'ouverture.
 */
export default async function ChapterPage({
  params,
}: {
  params: Promise<{ id: string; moduleId: string; chapterId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { id: courseId, moduleId, chapterId } = await params;
  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id!;

  const course = await db.trainingCourse.findFirst({ where: { id: courseId, OR: [{ organizationId: orgId }, { isPublic: true }] } });
  if (!course) notFound();

  const chapter = await db.trainingChapter.findFirst({
    where: { id: chapterId, moduleId },
    include: { module: { include: { chapters: { orderBy: { order: "asc" }, select: { id: true, title: true, order: true } } } }, quizzes: { select: { id: true, title: true } } },
  });
  if (!chapter) notFound();

  const enrollment = await db.trainingEnrollment.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (!enrollment) redirect(`/training/${courseId}`);

  await markChapterViewed(enrollment.id, chapterId);

  const siblings = chapter.module.chapters;
  const currentIndex = siblings.findIndex((c) => c.id === chapterId);
  const previous = currentIndex > 0 ? siblings[currentIndex - 1] : null;
  const next = currentIndex < siblings.length - 1 ? siblings[currentIndex + 1] : null;

  const quiz = chapter.quizzes[0] ?? null;
  let firstQuestion = null;
  if (quiz) {
    const questions = await getOrderedQuestions(quiz.id);
    if (questions.length > 0) firstQuestion = serializeForLearner(questions[0]);
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <Link href={`/training/${courseId}/modules/${moduleId}`} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="w-4 h-4" /> Retour au module
        </Link>
        <span className="text-xs text-gray-400">{chapter.code}</span>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-gray-900">{chapter.title}</h1>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-6 prose prose-sm max-w-none whitespace-pre-line text-gray-700">
        {chapter.content}
      </div>

      {(chapter.activityInstructions || chapter.expectedEvidence) && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 space-y-3">
          {chapter.activityInstructions && (
            <div>
              <h3 className="text-sm font-semibold text-blue-900">Activité</h3>
              <p className="text-sm text-blue-800 whitespace-pre-line mt-1">{chapter.activityInstructions}</p>
            </div>
          )}
          {chapter.expectedEvidence && (
            <div>
              <h3 className="text-sm font-semibold text-blue-900">Preuve attendue</h3>
              <p className="text-sm text-blue-800 whitespace-pre-line mt-1">{chapter.expectedEvidence}</p>
            </div>
          )}
        </div>
      )}

      {quiz && firstQuestion ? (
        <QuizChapterPlayer quizId={quiz.id} enrollmentId={enrollment.id} firstQuestion={firstQuestion} />
      ) : (
        <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4" /> Chapitre marqué comme lu.
        </div>
      )}

      <div className="flex items-center justify-between pt-2">
        {previous ? (
          <Link href={`/training/${courseId}/modules/${moduleId}/chapters/${previous.id}`} className="text-sm text-gray-500 hover:text-gray-700 flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> {previous.title}
          </Link>
        ) : <span />}
        {next && (
          <Link href={`/training/${courseId}/modules/${moduleId}/chapters/${next.id}`} className="text-sm text-[#145B8C] font-medium hover:underline flex items-center gap-1">
            {next.title} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
