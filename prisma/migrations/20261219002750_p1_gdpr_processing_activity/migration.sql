-- CreateEnum
CREATE TYPE "ProcessingLegalBasis" AS ENUM ('CONSENT', 'CONTRACT', 'LEGAL_OBLIGATION', 'VITAL_INTEREST', 'PUBLIC_INTEREST', 'LEGITIMATE_INTEREST');

-- CreateEnum
CREATE TYPE "ProcessingActivityStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "processing_activities" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT,
    "legalBasis" "ProcessingLegalBasis",
    "dataSubjectCategories" TEXT,
    "dataCategories" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recipients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "retentionPeriod" TEXT,
    "securityMeasures" TEXT,
    "crossBorderTransfer" BOOLEAN NOT NULL DEFAULT false,
    "transferCountries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "transferSafeguards" TEXT,
    "status" "ProcessingActivityStatus" NOT NULL DEFAULT 'DRAFT',
    "activatedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "processing_activities_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "processing_activities" ADD CONSTRAINT "processing_activities_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
