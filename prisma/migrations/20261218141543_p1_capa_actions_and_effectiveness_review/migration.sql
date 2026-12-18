-- CreateEnum
CREATE TYPE "CapaActionType" AS ENUM ('CORRECTIVE', 'PREVENTIVE');

-- CreateEnum
CREATE TYPE "EffectivenessVerdict" AS ENUM ('EFFECTIVE', 'NOT_EFFECTIVE');

-- AlterTable
ALTER TABLE "non_conformities" ADD COLUMN     "effectivenessNotes" TEXT,
ADD COLUMN     "effectivenessReviewedAt" TIMESTAMP(3),
ADD COLUMN     "effectivenessReviewedBy" TEXT,
ADD COLUMN     "effectivenessVerdict" "EffectivenessVerdict";

-- CreateTable
CREATE TABLE "capa_actions" (
    "id" TEXT NOT NULL,
    "nonConformityId" TEXT NOT NULL,
    "type" "CapaActionType" NOT NULL DEFAULT 'CORRECTIVE',
    "description" TEXT NOT NULL,
    "ownerId" TEXT,
    "dueDate" TIMESTAMP(3),
    "status" "ActionStatus" NOT NULL DEFAULT 'TODO',
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "capa_actions_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "non_conformities" ADD CONSTRAINT "non_conformities_effectivenessReviewedBy_fkey" FOREIGN KEY ("effectivenessReviewedBy") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capa_actions" ADD CONSTRAINT "capa_actions_nonConformityId_fkey" FOREIGN KEY ("nonConformityId") REFERENCES "non_conformities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capa_actions" ADD CONSTRAINT "capa_actions_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
