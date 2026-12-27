import { test, expect } from "@playwright/test";
import { e2eDb, registerAndEnrollAdminViaUI, cleanupOrgByName } from "./helpers";

// Couvre en navigateur réel le parcours complet de passage d'un quiz
// (/quiz/[id], consommé par app/(dashboard)/quiz/[id]/page.tsx), jamais
// testé en E2E jusqu'ici. C'est précisément ce manque de couverture qui a
// laissé passer, sans être jamais détecté, deux bugs réels corrigés la
// nuit du 2026-12-24 : GET /api/quiz/[id] et POST /api/quiz/[id]/attempt
// combinaient tous les deux `include` et `select` sur la relation
// `questions` — une option rejetée par Prisma — si bien que tout quiz
// contenant une vraie question faisait planter ces deux routes (500) en
// production. Les tests d'intégration existants n'appelaient ces routes
// qu'avec un client Prisma simulé, jamais contre une vraie question en
// base ; aucun test E2E n'existait sur ce parcours. Il n'existe aucune UI
// de création de quiz : on le dépose donc directement en base, comme pour
// les autres données hors formulaire dans cette suite.

const suffix = `e2e-quiz-${Date.now()}`;
let quizId: string;
let moduleId: string;
let courseId: string;

test.afterAll(async () => {
  // Nettoyage dans l'ordre inverse des dépendances (RESTRICT par défaut,
  // aucune cascade déclarée) : Question avant Quiz, Quiz avant Module,
  // Module avant Course — toutes manquantes dans cleanupOrgByName (qui ne
  // connaît pas les modèles de formation), donc nettoyées ici explicitement
  // avant d'appeler le nettoyage générique de l'organisation.
  if (quizId) {
    await e2eDb.answer.deleteMany({ where: { question: { quizId } } });
    await e2eDb.question.deleteMany({ where: { quizId } });
    await e2eDb.quiz.delete({ where: { id: quizId } }).catch(() => undefined);
  }
  if (moduleId) await e2eDb.trainingModule.delete({ where: { id: moduleId } }).catch(() => undefined);
  if (courseId) await e2eDb.trainingCourse.delete({ where: { id: courseId } }).catch(() => undefined);
  await cleanupOrgByName(`E2E Org ${suffix}`);
});

test("un administrateur passe un quiz réel de bout en bout et obtient son score", async ({ page }) => {
  const account = await registerAndEnrollAdminViaUI(page, suffix);

  const org = await e2eDb.organization.findFirstOrThrow({ where: { name: account.orgName } });

  const course = await e2eDb.trainingCourse.create({
    data: { organizationId: org.id, title: `Cours E2E ${suffix}`, isPublic: false },
  });
  courseId = course.id;
  const trainingModule = await e2eDb.trainingModule.create({
    data: { courseId: course.id, title: `Module E2E ${suffix}` },
  });
  moduleId = trainingModule.id;
  const quiz = await e2eDb.quiz.create({
    data: {
      moduleId: trainingModule.id,
      title: `Quiz E2E ${suffix}`,
      passingScore: 50,
      questions: {
        create: [{
          text: "Quelle est la bonne réponse ?",
          type: "SINGLE_CHOICE",
          order: 0,
          points: 1,
          answers: {
            create: [
              { text: "Bonne réponse", isCorrect: true, order: 0 },
              { text: "Mauvaise réponse", isCorrect: false, order: 1 },
            ],
          },
        }],
      },
    },
  });
  quizId = quiz.id;

  await page.goto(`/quiz/${quizId}`);
  await expect(page.getByRole("heading", { name: quiz.title })).toBeVisible();
  await page.getByRole("button", { name: "Commencer le quiz" }).click();

  await expect(page.getByText("Quelle est la bonne réponse ?")).toBeVisible();
  await page.getByRole("button", { name: "Bonne réponse" }).click();
  await page.getByRole("button", { name: "Terminer le quiz" }).click();

  await expect(page.getByText("Félicitations !")).toBeVisible();
  await expect(page.getByText("100%")).toBeVisible();

  const attempts = await e2eDb.quizAttempt.findMany({ where: { quizId } });
  expect(attempts).toHaveLength(1);
  expect(attempts[0].passed).toBe(true);
  expect(attempts[0].score).toBe(100);
});

// Trouvaille Vercel "Restored quiz submissions bypass configured attempt
// limits" (2026-12-27) : maxAttempts n'était jamais vérifié dans
// POST /api/quiz/[id]/attempt, qui acceptait une tentative supplémentaire
// indéfiniment malgré la limite configurée sur le quiz.
test("une tentative de quiz au-delà de maxAttempts est refusée (403), sans créer de tentative supplémentaire", async ({ page }) => {
  const localSuffix = `${suffix}-limit`;
  const account = await registerAndEnrollAdminViaUI(page, localSuffix);
  const org = await e2eDb.organization.findFirstOrThrow({ where: { name: account.orgName } });

  const course = await e2eDb.trainingCourse.create({
    data: { organizationId: org.id, title: `Cours limite E2E ${localSuffix}`, isPublic: false },
  });
  const trainingModule = await e2eDb.trainingModule.create({
    data: { courseId: course.id, title: `Module limite E2E ${localSuffix}` },
  });
  const quiz = await e2eDb.quiz.create({
    data: {
      moduleId: trainingModule.id,
      title: `Quiz limite E2E ${localSuffix}`,
      passingScore: 50,
      maxAttempts: 1,
      questions: {
        create: [{
          text: "Question unique",
          type: "SINGLE_CHOICE",
          order: 0,
          points: 1,
          answers: {
            create: [
              { text: "Bonne réponse", isCorrect: true, order: 0 },
              { text: "Mauvaise réponse", isCorrect: false, order: 1 },
            ],
          },
        }],
      },
    },
  });

  try {
    await page.goto(`/quiz/${quiz.id}`);
    await page.getByRole("button", { name: "Commencer le quiz" }).click();
    await page.getByRole("button", { name: "Bonne réponse" }).click();
    await page.getByRole("button", { name: "Terminer le quiz" }).click();
    await expect(page.getByText("Félicitations !")).toBeVisible();

    // Une deuxième tentative, directement contre l'API (aucun bouton
    // "repasser" n'existe dans l'UI actuelle) : doit être refusée puisque
    // maxAttempts (1) est déjà atteint.
    const secondAttempt = await page.request.post(`/api/quiz/${quiz.id}/attempt`, {
      data: { answers: {} },
    });
    expect(secondAttempt.status()).toBe(403);

    const attempts = await e2eDb.quizAttempt.findMany({ where: { quizId: quiz.id } });
    expect(attempts).toHaveLength(1);
  } finally {
    await e2eDb.answer.deleteMany({ where: { question: { quizId: quiz.id } } });
    await e2eDb.question.deleteMany({ where: { quizId: quiz.id } });
    await e2eDb.quiz.delete({ where: { id: quiz.id } }).catch(() => undefined);
    await e2eDb.trainingModule.delete({ where: { id: trainingModule.id } }).catch(() => undefined);
    await e2eDb.trainingCourse.delete({ where: { id: course.id } }).catch(() => undefined);
    await cleanupOrgByName(`E2E Org ${localSuffix}`);
  }
});
