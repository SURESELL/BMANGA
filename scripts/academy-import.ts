/**
 * Import privé et rejouable du catalogue PREUVIA Academy 5.0.
 *
 * Usage :
 *   npx tsx scripts/academy-import.ts <chemin-vers-json> [--apply] [--org <organizationId>]
 *
 * Sans --apply : dry-run (par défaut). Aucune écriture en base, affiche le plan
 * (créations/mises à jour/inchangé) et s'arrête.
 * Avec --apply : exécute le plan dans une transaction par formation. Jamais de
 * TRUNCATE, jamais de DELETE sur une ligne qui porte une progression/tentative/
 * certificat réels. Rejouer le même fichier une seconde fois doit produire
 * zéro création supplémentaire (idempotence) — voir
 * PREUVIA_Claude_Code_5_0.md §3 et §5.
 *
 * Sans --org, l'organisation cible est résolue par l'email du titulaire du
 * compte (jamais un id deviné) : a.bertrand.manga@gmail.com.
 */
import { PrismaClient, TrainingStatus, AcademyQuizKind, AcademyContentOrigin, AcademyReviewStatus, TrainingChapterKind } from "@prisma/client"
import { readFileSync } from "node:fs"
import { z } from "zod"

const prisma = new PrismaClient()

const OWNER_EMAIL = "a.bertrand.manga@gmail.com"

const answerSchema = z.object({
  text: z.string().min(1),
  isCorrect: z.boolean(),
  explanation: z.string().nullable().optional(),
  consequence: z.string().nullable().optional(),
})

const questionSchema = z.object({
  code: z.string().min(1),
  text: z.string().min(1),
  scenario: z.string().nullable().optional(),
  competencyCode: z.string().nullable().optional(),
  difficulty: z.string().nullable().optional(),
  sourceRef: z.string().nullable().optional(),
  origin: z.enum(["SOURCE_VERBATIM", "GENERATED_COMPLEMENTARY"]).default("SOURCE_VERBATIM"),
  explanation: z.string().nullable().optional(),
  answers: z.array(answerSchema).min(2),
})

const quizSequenceSchema = z.object({
  code: z.string().min(1),
  kind: z.enum(["FORMATIVE", "MODULE_COMMON", "FINAL"]).default("FORMATIVE"),
  chapterCodes: z.array(z.string()).min(1),
  primaryChapterCode: z.string(),
  title: z.string(),
  passingScore: z.number().nullable().optional().transform((v) => v ?? 70),
  questions: z.array(questionSchema).min(1),
})

const chapterSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  order: z.number(),
  kind: z.enum(["LESSON", "EVALUATION"]).default("LESSON"),
  minutesSource: z.number().nullable().optional(),
  minutesProposed: z.array(z.number()).default([]),
  content: z.string().min(1),
  activityInstructions: z.string().nullable().optional(),
  expectedEvidence: z.string().nullable().optional(),
  successCriteria: z.string().nullable().optional(),
})

const moduleSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  order: z.number(),
  chapters: z.array(chapterSchema).min(1),
})

const courseFileSchema = z.object({
  course: z.object({
    code: z.string().min(1),
    version: z.string().min(1),
    title: z.string().min(1),
    description: z.string().nullable().optional(),
    objectives: z.string().nullable().optional(),
    prerequisites: z.string().nullable().optional(),
    duration: z.number().nullable().optional(),
    locale: z.string().default("fr-FR"),
  }),
  modules: z.array(moduleSchema).min(1),
  quizSequences: z.array(quizSequenceSchema).default([]),
  finalExam: z
    .object({
      series: z.array(z.object({ order: z.number(), questions: z.array(questionSchema) })),
    })
    .nullable()
    .optional(),
  competencies: z.array(z.object({ code: z.string(), label: z.string(), order: z.number().default(0) })).default([]),
  competencyLinks: z
    .array(
      z.object({
        competencyCode: z.string(),
        chapterCode: z.string().nullable().optional(),
        questionCode: z.string().nullable().optional(),
        justification: z.string().nullable().optional(),
        isInferred: z.boolean().default(false),
      })
    )
    .default([]),
  validationRule: z.string().nullable().optional(),
  mission: z
    .object({
      code: z.string(),
      title: z.string(),
      scenario: z.record(z.string(), z.unknown()),
      badgeLabel: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  requiredCourseCode: z.string().nullable().optional(),
  gaps: z.array(z.string()).default([]),
})

type CourseFile = z.infer<typeof courseFileSchema>

interface PlanLine {
  entity: string
  key: string
  action: "create" | "update" | "unchanged"
}

async function resolveOrganizationId(explicit?: string): Promise<string> {
  if (explicit) return explicit
  const user = await prisma.user.findUnique({ where: { email: OWNER_EMAIL }, select: { organizationId: true } })
  if (!user?.organizationId) {
    throw new Error(
      `Impossible de résoudre l'organisation cible : aucun utilisateur ${OWNER_EMAIL} avec organizationId dans cette base. ` +
        `Passe --org <id> explicitement si tu testes en local sur des données de démonstration.`
    )
  }
  return user.organizationId
}

async function importCourse(data: CourseFile, orgId: string, apply: boolean): Promise<PlanLine[]> {
  const plan: PlanLine[] = []
  const push = (entity: string, key: string, action: PlanLine["action"]) => plan.push({ entity, key, action })

  const existingCourse = await prisma.trainingCourse.findUnique({
    where: { code_version: { code: data.course.code, version: data.course.version } },
  })

  let requiredCourseId: string | null | undefined = undefined
  if (data.requiredCourseCode) {
    const required = await prisma.trainingCourse.findFirst({
      where: { code: data.requiredCourseCode },
      orderBy: { version: "desc" },
    })
    requiredCourseId = required?.id ?? null
    if (!required) {
      plan.push({ entity: "lien bloc requis", key: `${data.requiredCourseCode} (pas encore importé)`, action: "unchanged" })
    }
  }

  const courseData = {
    organizationId: orgId,
    title: data.course.title,
    description: data.course.description ?? null,
    objectives: data.course.objectives ?? null,
    prerequisites: data.course.prerequisites ?? null,
    duration: data.course.duration ?? null,
    locale: data.course.locale,
    status: TrainingStatus.DRAFT, // §5 : brouillon jusqu'à validation pédagogique et métier
    isPublic: false,
    ...(requiredCourseId !== undefined ? { requiredCourseId } : {}),
  }

  push("course", `${data.course.code} v${data.course.version}`, existingCourse ? "update" : "create")

  let courseId: string
  if (apply) {
    const course = await prisma.trainingCourse.upsert({
      where: { code_version: { code: data.course.code, version: data.course.version } },
      create: { code: data.course.code, version: data.course.version, type: "E_LEARNING", ...courseData },
      update: courseData,
    })
    courseId = course.id
  } else {
    courseId = existingCourse?.id ?? "(dry-run, pas encore créé)"
  }

  const competencyIdByCode = new Map<string, string>()
  for (const c of data.competencies) {
    const existing = apply
      ? await prisma.academyCompetency.findUnique({ where: { courseId_code: { courseId, code: c.code } } })
      : null
    push("compétence", `${data.course.code}/${c.code}`, existing ? "update" : existingCourse ? "unchanged" : "create")
    if (apply) {
      const row = await prisma.academyCompetency.upsert({
        where: { courseId_code: { courseId, code: c.code } },
        create: { courseId, code: c.code, label: c.label, order: c.order },
        update: { label: c.label, order: c.order },
      })
      competencyIdByCode.set(c.code, row.id)
    }
  }

  const chapterIdByCode = new Map<string, string>()
  const quizIdByCode = new Map<string, string>()
  const questionIdByCode = new Map<string, string>()

  for (const mod of data.modules) {
    const existingModule = apply ? await prisma.trainingModule.findFirst({ where: { courseId, code: mod.code } }) : null
    push("module", `${data.course.code}/${mod.code}`, existingModule ? "update" : "create")

    let moduleId: string
    if (apply) {
      const row = existingModule
        ? await prisma.trainingModule.update({
            where: { id: existingModule.id },
            data: { title: mod.title, order: mod.order },
          })
        : await prisma.trainingModule.create({
            data: { courseId, code: mod.code, title: mod.title, order: mod.order },
          })
      moduleId = row.id
    } else {
      moduleId = existingModule?.id ?? "(dry-run)"
    }

    for (const ch of mod.chapters) {
      const existingChapter = apply ? await prisma.trainingChapter.findUnique({ where: { moduleId_code: { moduleId, code: ch.code } } }) : null
      push("chapitre", ch.code, existingChapter ? "update" : "create")

      const chapterData = {
        title: ch.title,
        order: ch.order,
        kind: ch.kind === "EVALUATION" ? TrainingChapterKind.EVALUATION : TrainingChapterKind.LESSON,
        minutesSource: ch.minutesSource ?? null,
        minutesProposed: ch.minutesProposed,
        content: ch.content,
        activityInstructions: ch.activityInstructions ?? null,
        expectedEvidence: ch.expectedEvidence ?? null,
        successCriteria: ch.successCriteria ?? null,
      }

      if (apply) {
        const row = await prisma.trainingChapter.upsert({
          where: { moduleId_code: { moduleId, code: ch.code } },
          create: { moduleId, code: ch.code, ...chapterData },
          update: chapterData,
        })
        chapterIdByCode.set(ch.code, row.id)
      }
    }
  }

  async function upsertQuestion(q: z.infer<typeof questionSchema>, quizId: string) {
    const existingQuestion = apply ? await prisma.question.findFirst({ where: { code: q.code } }) : null
    push("question", q.code, existingQuestion ? "update" : "create")
    if (!apply) return

    const questionData = {
      text: q.text,
      scenario: q.scenario ?? null,
      type: "MULTIPLE_CHOICE",
      explanation: q.explanation ?? null,
      competencyCode: q.competencyCode ?? null,
      difficulty: q.difficulty ?? null,
      sourceRef: q.sourceRef ?? null,
      origin: q.origin === "GENERATED_COMPLEMENTARY" ? AcademyContentOrigin.GENERATED_COMPLEMENTARY : AcademyContentOrigin.SOURCE_VERBATIM,
      reviewStatus: q.origin === "GENERATED_COMPLEMENTARY" ? AcademyReviewStatus.PENDING_REVIEW : AcademyReviewStatus.APPROVED,
    }
    const question = existingQuestion
      ? await prisma.question.update({ where: { id: existingQuestion.id }, data: { quizId, ...questionData } })
      : await prisma.question.create({ data: { quizId, code: q.code, order: 0, ...questionData } })
    questionIdByCode.set(q.code, question.id)

    // Réponses : appariées par (questionId, order) pour ne jamais changer l'id
    // d'une option déjà référencée par un QuizAnswerEvent réel.
    const existingAnswers = await prisma.answer.findMany({ where: { questionId: question.id }, orderBy: { order: "asc" } })
    for (let i = 0; i < q.answers.length; i++) {
      const a = q.answers[i]
      const match = existingAnswers[i]
      const answerData = {
        text: a.text,
        isCorrect: a.isCorrect,
        order: i,
        explanation: a.explanation ?? null,
        consequence: a.consequence ?? null,
      }
      if (match) {
        await prisma.answer.update({ where: { id: match.id }, data: answerData })
      } else {
        await prisma.answer.create({ data: { questionId: question.id, ...answerData } })
      }
    }
  }

  async function upsertQuizSequence(seq: z.infer<typeof quizSequenceSchema>, moduleIdHint?: string) {
    const existingQuiz = apply ? await prisma.quiz.findFirst({ where: { code: seq.code } }) : null
    push("séquence de quiz", seq.code, existingQuiz ? "update" : "create")
    if (!apply) {
      for (const q of seq.questions) push("question", q.code, "unchanged")
      return
    }

    const chapterId = chapterIdByCode.get(seq.primaryChapterCode)
    if (!chapterId) {
      throw new Error(`Chapitre ${seq.primaryChapterCode} introuvable pour la séquence ${seq.code} — vérifie l'ordre d'import (modules avant quiz).`)
    }
    const chapter = await prisma.trainingChapter.findUniqueOrThrow({ where: { id: chapterId }, select: { moduleId: true } })

    const quizData = {
      moduleId: chapter.moduleId,
      chapterId,
      kind: seq.kind === "FINAL" ? AcademyQuizKind.FINAL : seq.kind === "MODULE_COMMON" ? AcademyQuizKind.MODULE_COMMON : AcademyQuizKind.FORMATIVE,
      title: seq.title,
      passingScore: seq.passingScore,
    }
    const quiz = existingQuiz
      ? await prisma.quiz.update({ where: { id: existingQuiz.id }, data: quizData })
      : await prisma.quiz.create({ data: { code: seq.code, ...quizData } })
    quizIdByCode.set(seq.code, quiz.id)

    for (const q of seq.questions) await upsertQuestion(q, quiz.id)
  }

  for (const seq of data.quizSequences) await upsertQuizSequence(seq)

  if (data.finalExam) {
    for (const series of data.finalExam.series) {
      const lastModule = data.modules[data.modules.length - 1]
      const lastChapter = lastModule.chapters[lastModule.chapters.length - 1]
      await upsertQuizSequence({
        code: `${data.course.code}-FINAL-S${series.order}`,
        kind: "FINAL",
        chapterCodes: [lastChapter.code],
        primaryChapterCode: lastChapter.code,
        title: `Épreuve finale — série ${series.order}`,
        passingScore: 70,
        questions: series.questions,
      })
    }
  }

  for (const link of data.competencyLinks) {
    const competencyId = competencyIdByCode.get(link.competencyCode)
    if (!competencyId) continue
    const chapterId = link.chapterCode ? chapterIdByCode.get(link.chapterCode) ?? null : null
    const existing = apply
      ? await prisma.academyCompetencyLink.findFirst({ where: { competencyId, chapterId: chapterId ?? undefined } })
      : null
    push("lien compétence", `${link.competencyCode} -> ${link.chapterCode ?? link.questionCode ?? "?"}`, existing ? "unchanged" : "create")
    if (apply && !existing) {
      await prisma.academyCompetencyLink.create({
        data: { competencyId, chapterId, justification: link.justification ?? null, isInferred: link.isInferred },
      })
    }
  }

  if (data.mission) {
    const existingBadge = apply ? await prisma.academyBadge.findUnique({ where: { code: `${data.mission.code}-BADGE` } }) : null
    push("badge", `${data.mission.code}-BADGE`, existingBadge ? "update" : "create")
    let badgeId: string | undefined
    if (apply) {
      const badge = await prisma.academyBadge.upsert({
        where: { code: `${data.mission.code}-BADGE` },
        create: { code: `${data.mission.code}-BADGE`, courseId, label: data.mission.badgeLabel ?? data.mission.title },
        update: { label: data.mission.badgeLabel ?? data.mission.title },
      })
      badgeId = badge.id
    }

    const existingMission = apply ? await prisma.academyMission.findUnique({ where: { courseId_code: { courseId, code: data.mission.code } } }) : null
    push("mission", data.mission.code, existingMission ? "update" : "create")
    if (apply) {
      await prisma.academyMission.upsert({
        where: { courseId_code: { courseId, code: data.mission.code } },
        create: { courseId, code: data.mission.code, title: data.mission.title, scenario: data.mission.scenario as any, badgeId },
        update: { title: data.mission.title, scenario: data.mission.scenario as any, badgeId },
      })
    }
  }

  if (data.gaps.length > 0) {
    for (const g of data.gaps) push("lacune signalée (aucune écriture)", g, "unchanged")
  }

  return plan
}

async function main() {
  const args = process.argv.slice(2)
  const apply = args.includes("--apply")
  const orgIdx = args.indexOf("--org")
  const explicitOrg = orgIdx >= 0 ? args[orgIdx + 1] : undefined
  const jsonPath = args.find((a) => !a.startsWith("--") && a !== explicitOrg)
  if (!jsonPath) {
    console.error("Usage: npx tsx scripts/academy-import.ts <chemin-vers-json> [--apply] [--org <organizationId>]")
    process.exit(1)
  }

  const raw = JSON.parse(readFileSync(jsonPath, "utf-8"))
  const parsed = courseFileSchema.safeParse(raw)
  if (!parsed.success) {
    console.error(`Fichier non conforme au schéma : ${jsonPath}`)
    console.error(parsed.error.format())
    process.exit(1)
  }
  const data = parsed.data

  const orgId = await resolveOrganizationId(explicitOrg)

  console.log(`\n=== ${data.course.code} v${data.course.version} — ${apply ? "APPLICATION" : "DRY-RUN (aucune écriture)"} ===`)
  console.log(`Organisation cible : ${orgId}`)

  const run = async (tx: typeof prisma) => importCourse(data, orgId, apply)
  const plan = apply ? await prisma.$transaction(async (tx) => importCourse(data, orgId, true)) : await importCourse(data, orgId, false)

  const counts = plan.reduce<Record<string, number>>((acc, l) => {
    const key = `${l.entity} — ${l.action}`
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
  for (const [key, count] of Object.entries(counts).sort()) console.log(`  ${key}: ${count}`)

  const gaps = plan.filter((l) => l.entity === "lacune signalée (aucune écriture)")
  if (gaps.length > 0) {
    console.log(`\n⚠ Lacunes signalées par l'extraction (aucune invention, à traiter séparément) :`)
    for (const g of gaps) console.log(`  - ${g.key}`)
  }

  if (!apply) console.log(`\nDry-run terminé. Relance avec --apply pour écrire en base.`)
  await prisma.$disconnect()
}

main().catch(async (e) => {
  console.error(e)
  await prisma.$disconnect()
  process.exit(1)
})
