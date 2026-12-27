import { test, expect } from "@playwright/test";
import { hashPassword } from "../../lib/password";
import { e2eDb, loginViaUI } from "./helpers";

/**
 * Preuve navigateur réelle (PREUVIA_Claude_Code_5_0.md : "jamais déclarer
 * une opération effectuée sans preuve") que le lecteur de chapitre et le
 * quiz à correction immédiate fonctionnent sur une vraie formation importée
 * (FOR-DUERP-001, contenu réel, importé localement — voir compte rendu
 * final). Exerce : affichage du contenu verbatim, démarrage du quiz,
 * verrouillage immédiat du résultat après réponse, avancement vers la
 * question suivante.
 */
test.describe("PREUVIA Academy — lecteur de chapitre", () => {
  const suffix = `e2e-academy-${Date.now()}`;
  const email = `${suffix}@preuvia.test`;
  const password = "TestPass123";

  test.beforeAll(async () => {
    const course = await e2eDb.trainingCourse.findFirstOrThrow({ where: { code: "FOR-DUERP-001" } });
    await e2eDb.user.create({
      data: {
        email,
        name: "E2E Academy",
        role: "EMPLOYEE",
        organizationId: course.organizationId!,
        passwordHash: await hashPassword(password),
        isActive: true,
      },
    });
    const user = await e2eDb.user.findUniqueOrThrow({ where: { email } });
    await e2eDb.trainingEnrollment.create({ data: { userId: user.id, courseId: course.id } });
  });

  test.afterAll(async () => {
    const user = await e2eDb.user.findUnique({ where: { email } });
    if (user) {
      await e2eDb.quizAnswerEvent.deleteMany({ where: { attempt: { userId: user.id } } });
      await e2eDb.quizAttempt.deleteMany({ where: { userId: user.id } });
      await e2eDb.trainingChapterProgress.deleteMany({ where: { enrollment: { userId: user.id } } });
      await e2eDb.trainingEnrollment.deleteMany({ where: { userId: user.id } });
      await e2eDb.user.delete({ where: { id: user.id } });
    }
    await e2eDb.$disconnect();
  });

  test("consulter un chapitre réel et répondre au quiz avec correction immédiate", async ({ page }) => {
    const course = await e2eDb.trainingCourse.findFirstOrThrow({ where: { code: "FOR-DUERP-001" } });
    const quiz = await e2eDb.quiz.findFirstOrThrow({
      where: { module: { courseId: course.id }, kind: { not: "FINAL" }, chapterId: { not: null } },
      orderBy: { module: { order: "asc" } },
    });
    const chapter = await e2eDb.trainingChapter.findUniqueOrThrow({ where: { id: quiz.chapterId! } });

    await loginViaUI(page, email, password);

    await page.goto(`/training/${course.id}/modules/${chapter.moduleId}/chapters/${chapter.id}`);
    await expect(page.getByRole("heading", { name: chapter.title })).toBeVisible();

    await page.getByRole("button", { name: "Commencer le quiz" }).click();
    await expect(page.getByRole("button", { name: "Valider ma réponse" })).toBeVisible({ timeout: 10_000 });

    // Première option disponible, quelle qu'elle soit : le test vérifie le
    // mécanisme de verrouillage/révélation, pas une réponse précise.
    await page.getByTestId("quiz-answer-option").first().click();
    await page.getByRole("button", { name: "Valider ma réponse" }).click();

    // Un résultat explicite doit apparaître (bonne/mauvaise réponse colorée)
    // avant tout passage à la suite — jamais de défilement automatique.
    await expect(page.getByRole("button", { name: "Valider ma réponse" })).not.toBeVisible();
    await expect(page.getByRole("button", { name: /Question suivante|Retour au chapitre/ })).toBeVisible();
  });
});
