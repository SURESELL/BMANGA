-- CreateEnum
CREATE TYPE "MeasureReviewStatus" AS ENUM ('TO_REVIEW', 'DONE', 'TODO', 'NOT_APPLICABLE');

-- AlterTable
ALTER TABLE "action_plans" ADD COLUMN     "dueDateType" TEXT NOT NULL DEFAULT 'RECOMMENDED',
ADD COLUMN     "priorityReason" TEXT,
ADD COLUMN     "resources" TEXT,
ADD COLUMN     "successCriteria" TEXT;

-- AlterTable
ALTER TABLE "evidences" ADD COLUMN     "riskMeasureId" TEXT;

-- CreateTable
CREATE TABLE "risk_measures" (
    "id" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "reviewStatus" "MeasureReviewStatus" NOT NULL DEFAULT 'TO_REVIEW',
    "hazardPresent" BOOLEAN,
    "comment" TEXT,
    "completedAt" TIMESTAMP(3),
    "completedByUserId" TEXT,
    "completionJustification" TEXT,
    "verificationRequired" BOOLEAN NOT NULL DEFAULT false,
    "efficacyVerified" BOOLEAN NOT NULL DEFAULT false,
    "efficacyVerifiedAt" TIMESTAMP(3),
    "efficacyVerifiedByUserId" TEXT,
    "actionPlanId" TEXT,
    "naJustification" TEXT,
    "naReviewDate" TIMESTAMP(3),
    "naDecidedAt" TIMESTAMP(3),
    "naDecidedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "risk_measures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "risk_measures_actionPlanId_key" ON "risk_measures"("actionPlanId");

-- CreateIndex
CREATE INDEX "risk_measures_riskId_idx" ON "risk_measures"("riskId");

-- CreateIndex
CREATE INDEX "risk_measures_organizationId_reviewStatus_idx" ON "risk_measures"("organizationId", "reviewStatus");

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_riskId_fkey" FOREIGN KEY ("riskId") REFERENCES "risks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_completedByUserId_fkey" FOREIGN KEY ("completedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_efficacyVerifiedByUserId_fkey" FOREIGN KEY ("efficacyVerifiedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_naDecidedByUserId_fkey" FOREIGN KEY ("naDecidedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_measures" ADD CONSTRAINT "risk_measures_actionPlanId_fkey" FOREIGN KEY ("actionPlanId") REFERENCES "action_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_riskMeasureId_fkey" FOREIGN KEY ("riskMeasureId") REFERENCES "risk_measures"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reprise de données (non destructive) : chaque risque portant un texte libre
-- `existingMeasures` reçoit UNE mesure structurée « À examiner » (TO_REVIEW),
-- jamais présélectionnée à un autre état. `risks.existingMeasures` n'est ni
-- modifié ni supprimé. NOT EXISTS : rejouable sans créer de doublon.
INSERT INTO "risk_measures" ("id", "riskId", "organizationId", "description", "reviewStatus", "updatedAt")
SELECT gen_random_uuid()::text, r."id", r."organizationId", r."existingMeasures", 'TO_REVIEW', CURRENT_TIMESTAMP
FROM "risks" r
WHERE r."existingMeasures" ~ '\S'
  AND NOT EXISTS (SELECT 1 FROM "risk_measures" m WHERE m."riskId" = r."id");
