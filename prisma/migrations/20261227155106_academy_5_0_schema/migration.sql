-- CreateEnum
CREATE TYPE "AcademyQuizKind" AS ENUM ('FORMATIVE', 'MODULE_COMMON', 'FINAL');

-- CreateEnum
CREATE TYPE "AcademyContentOrigin" AS ENUM ('SOURCE_VERBATIM', 'GENERATED_COMPLEMENTARY');

-- CreateEnum
CREATE TYPE "AcademyReviewStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED');

-- CreateEnum
CREATE TYPE "TrainingChapterKind" AS ENUM ('LESSON', 'EVALUATION');

-- CreateEnum
CREATE TYPE "TrainingChapterStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'TO_REVIEW', 'AWAITING_TUTOR');

-- CreateEnum
CREATE TYPE "QuizAttemptStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "AcademyCompetencyStatus" AS ENUM ('NOT_OBSERVED', 'TO_REDO', 'ACQUIRED');

-- CreateEnum
CREATE TYPE "CertificateFamily" AS ENUM ('MODULE_COMPLETION', 'COURSE_COMPLETION', 'ACQUIS_RECORD');

-- CreateEnum
CREATE TYPE "CertificateStatus" AS ENUM ('QUEUED_MISSING_SIGNATURE', 'ISSUED', 'SUPERSEDED', 'REVOKED');

-- AlterTable
ALTER TABLE "answers" ADD COLUMN     "consequence" TEXT,
ADD COLUMN     "explanation" TEXT;

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "enrollmentId" TEXT,
ADD COLUMN     "family" "CertificateFamily" NOT NULL DEFAULT 'COURSE_COMPLETION',
ADD COLUMN     "moduleId" TEXT,
ADD COLUMN     "scopeKey" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "signatureAssetId" TEXT,
ADD COLUMN     "status" "CertificateStatus" NOT NULL DEFAULT 'QUEUED_MISSING_SIGNATURE',
ADD COLUMN     "supersedesId" TEXT;

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "code" TEXT,
ADD COLUMN     "competencyCode" TEXT,
ADD COLUMN     "difficulty" TEXT,
ADD COLUMN     "origin" "AcademyContentOrigin" NOT NULL DEFAULT 'SOURCE_VERBATIM',
ADD COLUMN     "reviewStatus" "AcademyReviewStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "scenario" TEXT,
ADD COLUMN     "sourceRef" TEXT;

-- AlterTable
ALTER TABLE "quiz_attempts" ADD COLUMN     "enrollmentId" TEXT,
ADD COLUMN     "resumeQuestionIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" "QuizAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
ALTER COLUMN "score" DROP NOT NULL,
ALTER COLUMN "passed" DROP NOT NULL;

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "chapterId" TEXT,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "kind" "AcademyQuizKind" NOT NULL DEFAULT 'FORMATIVE',
ADD COLUMN     "sequenceOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "training_courses" ADD COLUMN     "code" TEXT,
ADD COLUMN     "locale" TEXT NOT NULL DEFAULT 'fr-FR',
ADD COLUMN     "requiredCourseId" TEXT,
ADD COLUMN     "version" TEXT;

-- AlterTable
ALTER TABLE "training_modules" ADD COLUMN     "code" TEXT;

-- CreateTable
CREATE TABLE "training_chapters" (
    "id" TEXT NOT NULL,
    "moduleId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "kind" "TrainingChapterKind" NOT NULL DEFAULT 'LESSON',
    "isFacultatif" BOOLEAN NOT NULL DEFAULT false,
    "minutesSource" INTEGER,
    "minutesProposed" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "content" TEXT NOT NULL,
    "activityInstructions" TEXT,
    "expectedEvidence" TEXT,
    "successCriteria" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_chapters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_chapter_progress" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "chapterId" TEXT NOT NULL,
    "status" "TrainingChapterStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "weight" DOUBLE PRECISION NOT NULL,
    "lastPosition" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "training_chapter_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_answer_events" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_answer_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_competencies" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "academy_competencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_competency_links" (
    "id" TEXT NOT NULL,
    "competencyId" TEXT NOT NULL,
    "chapterId" TEXT,
    "questionId" TEXT,
    "justification" TEXT,
    "isInferred" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academy_competency_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_competency_evaluations" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "competencyId" TEXT NOT NULL,
    "status" "AcademyCompetencyStatus" NOT NULL DEFAULT 'NOT_OBSERVED',
    "evidenceRef" TEXT,
    "evaluatorId" TEXT,
    "comment" TEXT,
    "evaluatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academy_competency_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_missions" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scenario" JSONB NOT NULL,
    "badgeId" TEXT,

    CONSTRAINT "academy_missions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_badges" (
    "id" TEXT NOT NULL,
    "courseId" TEXT,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "criteria" TEXT,

    CONSTRAINT "academy_badges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "academy_badge_awards" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "badgeId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "evidenceRef" TEXT,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "academy_badge_awards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificate_signature_assets" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "signatoryName" TEXT NOT NULL,
    "signatoryTitle" TEXT,
    "signatureFileUrl" TEXT NOT NULL,
    "stampFileUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "activatedBy" TEXT,
    "activatedAt" TIMESTAMP(3),
    "revokedBy" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "certificate_signature_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "training_chapters_moduleId_code_key" ON "training_chapters"("moduleId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "training_chapter_progress_enrollmentId_chapterId_key" ON "training_chapter_progress"("enrollmentId", "chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_answer_events_attemptId_questionId_key" ON "quiz_answer_events"("attemptId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "academy_competencies_courseId_code_key" ON "academy_competencies"("courseId", "code");

-- CreateIndex
CREATE INDEX "academy_competency_evaluations_enrollmentId_competencyId_idx" ON "academy_competency_evaluations"("enrollmentId", "competencyId");

-- CreateIndex
CREATE UNIQUE INDEX "academy_missions_courseId_code_key" ON "academy_missions"("courseId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "academy_badges_code_key" ON "academy_badges"("code");

-- CreateIndex
CREATE UNIQUE INDEX "academy_badge_awards_userId_badgeId_enrollmentId_key" ON "academy_badge_awards"("userId", "badgeId", "enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "certificate_signature_assets_organizationId_version_key" ON "certificate_signature_assets"("organizationId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_supersedesId_key" ON "certificates"("supersedesId");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_enrollmentId_family_scopeKey_key" ON "certificates"("enrollmentId", "family", "scopeKey");

-- CreateIndex
CREATE UNIQUE INDEX "training_courses_code_version_key" ON "training_courses"("code", "version");

-- AddForeignKey
ALTER TABLE "training_courses" ADD CONSTRAINT "training_courses_requiredCourseId_fkey" FOREIGN KEY ("requiredCourseId") REFERENCES "training_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_chapters" ADD CONSTRAINT "training_chapters_moduleId_fkey" FOREIGN KEY ("moduleId") REFERENCES "training_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_chapter_progress" ADD CONSTRAINT "training_chapter_progress_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "training_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "training_chapter_progress" ADD CONSTRAINT "training_chapter_progress_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "training_chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "training_chapters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "training_enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answer_events" ADD CONSTRAINT "quiz_answer_events_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competencies" ADD CONSTRAINT "academy_competencies_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "training_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competency_links" ADD CONSTRAINT "academy_competency_links_competencyId_fkey" FOREIGN KEY ("competencyId") REFERENCES "academy_competencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competency_links" ADD CONSTRAINT "academy_competency_links_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "training_chapters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competency_evaluations" ADD CONSTRAINT "academy_competency_evaluations_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "training_enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competency_evaluations" ADD CONSTRAINT "academy_competency_evaluations_competencyId_fkey" FOREIGN KEY ("competencyId") REFERENCES "academy_competencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_competency_evaluations" ADD CONSTRAINT "academy_competency_evaluations_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_missions" ADD CONSTRAINT "academy_missions_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "training_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_missions" ADD CONSTRAINT "academy_missions_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "academy_badges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_badges" ADD CONSTRAINT "academy_badges_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "training_courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_badge_awards" ADD CONSTRAINT "academy_badge_awards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_badge_awards" ADD CONSTRAINT "academy_badge_awards_badgeId_fkey" FOREIGN KEY ("badgeId") REFERENCES "academy_badges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "academy_badge_awards" ADD CONSTRAINT "academy_badge_awards_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "training_enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_signature_assets" ADD CONSTRAINT "certificate_signature_assets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_signature_assets" ADD CONSTRAINT "certificate_signature_assets_activatedBy_fkey" FOREIGN KEY ("activatedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificate_signature_assets" ADD CONSTRAINT "certificate_signature_assets_revokedBy_fkey" FOREIGN KEY ("revokedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "training_enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_signatureAssetId_fkey" FOREIGN KEY ("signatureAssetId") REFERENCES "certificate_signature_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "certificates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

