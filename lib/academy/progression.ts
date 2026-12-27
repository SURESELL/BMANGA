import { db } from "@/lib/db"
import type { TrainingChapterStatus } from "@prisma/client"

/**
 * Progression à 3 niveaux (PREUVIA_Claude_Code_5_0.md §4) : le niveau
 * "chapitre" est la seule donnée stockée (TrainingChapterProgress). Les
 * niveaux "module" et "formation" sont toujours recalculés à la lecture par
 * somme pondérée des chapitres — jamais stockés en doublon, pour ne jamais
 * désynchroniser un pourcentage mis en cache d'un état réel. "Additionner
 * les poids enfants directement, sans moyenne naïve des pourcentages" :
 * une somme de poids, jamais une moyenne de pourcentages de tailles
 * différentes.
 */

export function computeChapterWeight(chapter: { minutesProposed: number[]; minutesSource: number | null }): number {
  const proposed = chapter.minutesProposed.reduce((a, b) => a + b, 0)
  if (proposed > 0) return proposed
  if (chapter.minutesSource && chapter.minutesSource > 0) return chapter.minutesSource
  return 1 // poids neutre si aucune durée n'est connue, plutôt que diviser par zéro
}

export interface ChapterProgressView {
  chapterId: string
  code: string
  title: string
  status: TrainingChapterStatus
  weight: number
  earnedWeight: number
}

export interface ModuleProgressView {
  moduleId: string
  code: string | null
  title: string
  weightSum: number
  earnedSum: number
  pct: number
  chapters: ChapterProgressView[]
}

export interface CourseProgressView {
  weightSum: number
  earnedSum: number
  pct: number
  modules: ModuleProgressView[]
}

/**
 * Crédit partiel : une question répondue sur un quiz formatif lié au
 * chapitre compte proportionnellement, sans jamais arrondir à 100 % avant
 * la dernière obligation. Un chapitre sans quiz lié est acquis dès sa
 * lecture (status COMPLETED posé par l'API de consultation).
 */
async function earnedWeightForChapter(
  chapterId: string,
  status: TrainingChapterStatus,
  weight: number,
  enrollmentId: string
): Promise<number> {
  if (status === "COMPLETED") return weight
  if (status === "NOT_STARTED") return 0

  const quizzes = await db.quiz.findMany({ where: { chapterId }, select: { id: true, _count: { select: { questions: true } } } })
  const totalQuestions = quizzes.reduce((sum, q) => sum + q._count.questions, 0)
  if (totalQuestions === 0) return weight * 0.5 // en cours de lecture, aucun quiz pour affiner : crédit partiel neutre

  const answeredEvents = await db.quizAnswerEvent.count({
    where: { attempt: { enrollmentId, quizId: { in: quizzes.map((q) => q.id) } } },
  })
  const ratio = Math.min(answeredEvents / totalQuestions, 1)
  // Jamais 100 % tant que le statut n'est pas officiellement COMPLETED (la
  // dernière obligation du chapitre, ex. visa ou dernière question, reste à
  // couvrir) — on plafonne le crédit partiel à 95 % du poids.
  return weight * Math.min(ratio, 0.95)
}

export async function getProgressSnapshot(enrollmentId: string): Promise<CourseProgressView> {
  const enrollment = await db.trainingEnrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: {
      course: {
        include: {
          modules: {
            orderBy: { order: "asc" },
            include: { chapters: { orderBy: { order: "asc" } } },
          },
        },
      },
      chapterProgress: true,
    },
  })

  const progressByChapterId = new Map(enrollment.chapterProgress.map((p) => [p.chapterId, p]))

  const modules: ModuleProgressView[] = []
  for (const mod of enrollment.course.modules) {
    const chapters: ChapterProgressView[] = []
    for (const chapter of mod.chapters) {
      const progress = progressByChapterId.get(chapter.id)
      const weight = progress?.weight ?? computeChapterWeight(chapter)
      const status: TrainingChapterStatus = progress?.status ?? "NOT_STARTED"
      const earnedWeight = await earnedWeightForChapter(chapter.id, status, weight, enrollmentId)
      chapters.push({ chapterId: chapter.id, code: chapter.code, title: chapter.title, status, weight, earnedWeight })
    }
    const weightSum = chapters.reduce((a, c) => a + c.weight, 0)
    const earnedSum = chapters.reduce((a, c) => a + c.earnedWeight, 0)
    modules.push({
      moduleId: mod.id,
      code: mod.code,
      title: mod.title,
      weightSum,
      earnedSum,
      pct: weightSum > 0 ? Math.round((earnedSum / weightSum) * 100) : 0,
      chapters,
    })
  }

  const weightSum = modules.reduce((a, m) => a + m.weightSum, 0)
  const earnedSum = modules.reduce((a, m) => a + m.earnedSum, 0)

  return {
    weightSum,
    earnedSum,
    pct: weightSum > 0 ? Math.round((earnedSum / weightSum) * 100) : 0,
    modules,
  }
}

/** Marque un chapitre vu/en cours. Un chapitre sans quiz lié est acquis dès sa lecture. */
export async function markChapterViewed(enrollmentId: string, chapterId: string) {
  const chapter = await db.trainingChapter.findUniqueOrThrow({ where: { id: chapterId } })
  const hasQuiz = (await db.quiz.count({ where: { chapterId } })) > 0
  const weight = computeChapterWeight(chapter)

  return db.trainingChapterProgress.upsert({
    where: { enrollmentId_chapterId: { enrollmentId, chapterId } },
    create: {
      enrollmentId,
      chapterId,
      status: hasQuiz ? "IN_PROGRESS" : "COMPLETED",
      weight,
      startedAt: new Date(),
      completedAt: hasQuiz ? null : new Date(),
    },
    update: hasQuiz ? {} : { status: "COMPLETED", completedAt: new Date() },
  })
}

/** Appelé quand une tentative de quiz FORMATIVE/MODULE_COMMON liée à un chapitre se termine. */
export async function markChapterCompletedByQuiz(enrollmentId: string, chapterId: string) {
  const chapter = await db.trainingChapter.findUniqueOrThrow({ where: { id: chapterId } })
  const weight = computeChapterWeight(chapter)
  await db.trainingChapterProgress.upsert({
    where: { enrollmentId_chapterId: { enrollmentId, chapterId } },
    create: { enrollmentId, chapterId, status: "COMPLETED", weight, startedAt: new Date(), completedAt: new Date() },
    update: { status: "COMPLETED", completedAt: new Date() },
  })
}
