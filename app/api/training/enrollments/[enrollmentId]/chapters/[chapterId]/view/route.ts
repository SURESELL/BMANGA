import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { markChapterViewed } from "@/lib/academy/progression";

/**
 * Marque un chapitre comme consulté par l'apprenant inscrit — signal de
 * progression de niveau "chapitre" (PREUVIA_Claude_Code_5_0.md §4). Un
 * chapitre sans quiz lié est acquis dès cet appel ; sinon il passe
 * "en cours" jusqu'à ce que son quiz se termine (voir
 * lib/academy/progression.ts markChapterCompletedByQuiz).
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ enrollmentId: string; chapterId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { enrollmentId, chapterId } = await params;
  const userId = session.user.id!;

  // L'inscription doit appartenir à l'utilisateur authentifié : sans ce
  // contrôle, n'importe quel compte pourrait avancer la progression d'un
  // autre apprenant en devinant un enrollmentId.
  const enrollment = await db.trainingEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment || enrollment.userId !== userId) {
    return NextResponse.json({ error: "Inscription introuvable" }, { status: 404 });
  }

  // Le chapitre doit appartenir au cours de cette inscription — sinon on
  // pourrait créditer la progression d'une formation avec un chapitre d'une
  // autre formation entièrement différente.
  const chapter = await db.trainingChapter.findFirst({
    where: { id: chapterId, module: { courseId: enrollment.courseId } },
  });
  if (!chapter) return NextResponse.json({ error: "Chapitre introuvable pour cette formation" }, { status: 404 });

  const progress = await markChapterViewed(enrollmentId, chapterId);
  return NextResponse.json(progress);
}
