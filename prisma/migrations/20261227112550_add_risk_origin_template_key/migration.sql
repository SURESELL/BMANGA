-- CreateEnum
CREATE TYPE "RiskOrigin" AS ENUM ('HUMAN', 'SECTOR_TEMPLATE');

-- AlterTable
ALTER TABLE "risks" ADD COLUMN     "origin" "RiskOrigin" NOT NULL DEFAULT 'HUMAN',
ADD COLUMN     "templateKey" TEXT;

-- CreateIndex
CREATE INDEX "risks_organizationId_templateKey_idx" ON "risks"("organizationId", "templateKey");
