import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Circle, Clock, Loader2 } from "lucide-react";
import { getProgressSnapshot } from "@/lib/academy/progression";

export default async function ModulePage({ params }: { params: Promise<{ id: string; moduleId: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { id: courseId, moduleId } = await params;
  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id!;

  const course = await db.trainingCourse.findFirst({ where: { id: courseId, OR: [{ organizationId: orgId }, { isPublic: true }] } });
  if (!course) notFound();

  const trainingModule = await db.trainingModule.findFirst({
    where: { id: moduleId, courseId },
    include: { chapters: { orderBy: { order: "asc" } } },
  });
  if (!trainingModule) notFound();

  const enrollment = await db.trainingEnrollment.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (!enrollment) redirect(`/training/${courseId}`);

  const snapshot = await getProgressSnapshot(enrollment.id);
  const moduleProgress = snapshot.modules.find((m) => m.moduleId === moduleId);
  const statusByChapter = new Map(moduleProgress?.chapters.map((c) => [c.chapterId, c.status]) ?? []);

  // "Reprendre exactement ici" : le premier chapitre non terminé.
  const resumeChapter = trainingModule.chapters.find((c) => statusByChapter.get(c.id) !== "COMPLETED") ?? trainingModule.chapters[0];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center justify-between">
        <Link href={`/training/${courseId}`} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700">
          <ArrowLeft className="w-4 h-4" /> Retour à la formation
        </Link>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-gray-900">{trainingModule.title}</h1>
        {moduleProgress && (
          <div className="mt-3">
            <div className="w-full bg-gray-100 rounded-full h-2">
              <div className="bg-[#145B8C] h-2 rounded-full transition-all" style={{ width: `${moduleProgress.pct}%` }} />
            </div>
            <p className="text-xs text-gray-400 mt-1">{moduleProgress.pct}% complété</p>
          </div>
        )}
      </div>

      {resumeChapter && (
        <Link
          href={`/training/${courseId}/modules/${moduleId}/chapters/${resumeChapter.id}`}
          className="block bg-[#145B8C] text-white rounded-xl px-5 py-3 text-sm font-medium text-center hover:bg-[#0B1F33] transition-colors"
        >
          Reprendre exactement ici — {resumeChapter.title}
        </Link>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <ul className="divide-y divide-gray-100">
          {trainingModule.chapters.map((chapter, i) => {
            const status = statusByChapter.get(chapter.id) ?? "NOT_STARTED";
            return (
              <li key={chapter.id}>
                <Link href={`/training/${courseId}/modules/${moduleId}/chapters/${chapter.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 transition-colors">
                  <div className="shrink-0">
                    {status === "COMPLETED" ? (
                      <CheckCircle2 className="w-5 h-5 text-green-600" />
                    ) : status === "IN_PROGRESS" ? (
                      <Loader2 className="w-5 h-5 text-blue-500" />
                    ) : (
                      <Circle className="w-5 h-5 text-gray-300" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900">{i + 1}. {chapter.title}</p>
                  </div>
                  {chapter.minutesProposed.length > 0 && (
                    <span className="flex items-center gap-1 text-xs text-gray-400 shrink-0">
                      <Clock className="w-3 h-3" /> {chapter.minutesProposed.reduce((a, b) => a + b, 0)} min
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
