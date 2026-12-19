-- CreateEnum
CREATE TYPE "AipdStatus" AS ENUM ('DRAFT', 'VALIDATED');

-- CreateEnum
CREATE TYPE "AipdResidualRisk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "processing_activities" ADD COLUMN     "requiresAipd" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "data_protection_impact_assessments" (
    "id" TEXT NOT NULL,
    "processingActivityId" TEXT NOT NULL,
    "status" "AipdStatus" NOT NULL DEFAULT 'DRAFT',
    "necessity" TEXT,
    "proportionality" TEXT,
    "risksDescription" TEXT,
    "mitigationMeasures" TEXT,
    "residualRisk" "AipdResidualRisk",
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_protection_impact_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_versions" (
    "id" TEXT NOT NULL,
    "processingActivityId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consent_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" TEXT NOT NULL,
    "consentVersionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "givenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "data_protection_impact_assessments_processingActivityId_key" ON "data_protection_impact_assessments"("processingActivityId");

-- CreateIndex
CREATE UNIQUE INDEX "consent_versions_processingActivityId_version_key" ON "consent_versions"("processingActivityId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "consent_records_consentVersionId_userId_key" ON "consent_records"("consentVersionId", "userId");

-- AddForeignKey
ALTER TABLE "data_protection_impact_assessments" ADD CONSTRAINT "data_protection_impact_assessments_processingActivityId_fkey" FOREIGN KEY ("processingActivityId") REFERENCES "processing_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_versions" ADD CONSTRAINT "consent_versions_processingActivityId_fkey" FOREIGN KEY ("processingActivityId") REFERENCES "processing_activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_consentVersionId_fkey" FOREIGN KEY ("consentVersionId") REFERENCES "consent_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
