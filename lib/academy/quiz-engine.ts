import { db } from "@/lib/db"

/**
 * Moteur de correction immédiate (PREUVIA_Claude_Code_5_0.md §4) : chaque
 * réponse est verrouillée côté serveur à la première soumission — un rejeu
 * réseau de la même requête ne doit ni changer le score ni exposer une
 * solution non jouée. La contrainte d'unicité (attemptId, questionId) sur
 * QuizAnswerEvent porte cette garantie en base ; ce module porte la logique
 * applicative autour.
 */

export type LearnerQuestion = {
  id: string
  code: string | null
  text: string
  scenario: string | null
  order: number
  answers: { id: string; text: string; order: number }[]
}

export type AnsweredResult = {
  isCorrect: boolean
  correctAnswerId: string
  explanation: string | null
  answers: { id: string; isCorrect: boolean; explanation: string | null; consequence: string | null }[]
}

export async function getOrderedQuestions(quizId: string) {
  return db.question.findMany({
    where: { quizId },
    orderBy: { order: "asc" },
    include: { answers: { orderBy: { order: "asc" } } },
  })
}

/** Jamais exposer `isCorrect`/`explanation` tant que la question n'a pas été jouée. */
export function serializeForLearner(question: Awaited<ReturnType<typeof getOrderedQuestions>>[number]): LearnerQuestion {
  return {
    id: question.id,
    code: question.code,
    text: question.text,
    scenario: question.scenario,
    order: question.order,
    answers: question.answers.map((a) => ({ id: a.id, text: a.text, order: a.order })),
  }
}

export function revealResult(question: Awaited<ReturnType<typeof getOrderedQuestions>>[number], chosenAnswerId: string): AnsweredResult {
  const correct = question.answers.find((a) => a.isCorrect)
  return {
    isCorrect: chosenAnswerId === correct?.id,
    correctAnswerId: correct?.id ?? "",
    explanation: question.explanation,
    answers: question.answers.map((a) => ({
      id: a.id,
      isCorrect: a.isCorrect,
      explanation: a.explanation,
      consequence: a.consequence,
    })),
  }
}

/** Score = pourcentage de bonnes réponses parmi les événements enregistrés pour cette tentative. */
export async function computeAttemptScore(attemptId: string) {
  const events = await db.quizAnswerEvent.findMany({ where: { attemptId } })
  if (events.length === 0) return 0
  const correct = events.filter((e) => e.isCorrect).length
  return (correct / events.length) * 100
}
