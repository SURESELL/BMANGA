import { db } from "@/lib/db";
import { getProgressSnapshot } from "@/lib/academy/progression";
import { issueOrQueueCertificate } from "@/lib/academy/certificates";

/**
 * Décerne, une seule fois par (apprenant, badge, inscription), la
 * distinction privée liée à la mission narrative de la formation — jamais
 * affichée publiquement, jamais utilisée comme preuve d'habilitation réelle
 * (distincte de WorkerSkill, voir prisma/schema.prisma).
 */
async function awardCourseBadge(enrollmentId: string, courseId: string) {
  const mission = await db.academyMission.findFirst({ where: { courseId }, include: { badge: true } });
  if (!mission?.badge) return;

  const enrollment = await db.trainingEnrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { userId: true } });

  await db.academyBadgeAward.upsert({
    where: { userId_badgeId_enrollmentId: { userId: enrollment.userId, badgeId: mission.badge.id, enrollmentId } },
    create: { userId: enrollment.userId, badgeId: mission.badge.id, enrollmentId },
    update: {},
  });
}

/**
 * Vérifie, après un événement de complétion (quiz terminé, compétence
 * évaluée), si un ou plusieurs certificats doivent être émis ou mis en
 * file d'attente — jamais pendant l'import (PREUVIA_Claude_Code_5_0.md
 * §4 : "jamais de certificat réel pendant l'import ou les tests").
 * Idempotent par construction (voir issueOrQueueCertificate).
 */
export async function checkAndIssueCertificates(enrollmentId: string) {
  const enrollment = await db.trainingEnrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: { course: { select: { id: true, title: true } } },
  });

  const snapshot = await getProgressSnapshot(enrollmentId);

  // Certificat de module : chaque module entièrement acquis (100 %) obtient
  // le sien, indépendamment de l'avancement du reste de la formation.
  for (const mod of snapshot.modules) {
    if (mod.pct === 100 && mod.weightSum > 0) {
      await issueOrQueueCertificate({
        enrollmentId,
        family: "MODULE_COMPLETION",
        scopeKey: mod.moduleId,
        title: `${enrollment.course.title} — ${mod.title}`,
      });
    }
  }

  // Certificat de formation : tous les chapitres acquis ET l'épreuve finale
  // réussie (une épreuve FINAL ne fait jamais avancer la progression des
  // chapitres, voir lib/academy/progression.ts — elle est vérifiée ici,
  // séparément, comme dernière obligation).
  if (snapshot.pct === 100) {
    const finalQuiz = await db.quiz.findFirst({ where: { module: { courseId: enrollment.courseId }, kind: "FINAL" } });
    const finalPassed = finalQuiz
      ? await db.quizAttempt.findFirst({
          where: { enrollmentId, quizId: finalQuiz.id, status: "COMPLETED", passed: true },
        })
      : true; // formation sans épreuve finale distincte

    if (finalPassed) {
      await issueOrQueueCertificate({
        enrollmentId,
        family: "COURSE_COMPLETION",
        scopeKey: "",
        title: enrollment.course.title,
        score: finalQuiz && finalPassed && typeof finalPassed === "object" ? finalPassed.score : null,
      });

      // Gamification (§4) : la distinction privée de la mission narrative du
      // cours est décernée uniquement sur preuve réelle de complétion —
      // jamais à l'import, jamais sans l'événement de réussite correspondant.
      await awardCourseBadge(enrollmentId, enrollment.courseId);
    }
  }

  // Certificat "dossier des acquis" : toutes les compétences de la
  // formation évaluées ACQUIRED pour cette inscription (dernière évaluation
  // par compétence — jamais une acquisition automatique, voir
  // app/api/.../competencies/[competencyId]/evaluate/route.ts).
  const competencies = await db.academyCompetency.findMany({ where: { courseId: enrollment.courseId } });
  if (competencies.length > 0) {
    const allAcquired = await Promise.all(
      competencies.map(async (c) => {
        const latest = await db.academyCompetencyEvaluation.findFirst({
          where: { enrollmentId, competencyId: c.id },
          orderBy: { evaluatedAt: "desc" },
        });
        return latest?.status === "ACQUIRED";
      })
    );
    if (allAcquired.every(Boolean)) {
      await issueOrQueueCertificate({
        enrollmentId,
        family: "ACQUIS_RECORD",
        scopeKey: "",
        title: `${enrollment.course.title} — Dossier des acquis`,
      });
    }
  }
}
