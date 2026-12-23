-- CreateEnum
CREATE TYPE "DataSourceOrigin" AS ENUM ('INTERNAL', 'EXTERNAL', 'WEB');

-- CreateEnum
CREATE TYPE "DataSourceQuarantineStatus" AS ENUM ('PENDING', 'CLEARED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DataPropositionStatus" AS ENUM ('PENDING', 'VALIDATED', 'REJECTED');

-- CreateTable
CREATE TABLE "data_sources" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "origin" "DataSourceOrigin" NOT NULL,
    "reference" TEXT NOT NULL,
    "url" TEXT,
    "licence" TEXT,
    "perimeter" TEXT,
    "fingerprint" TEXT NOT NULL,
    "quarantineStatus" "DataSourceQuarantineStatus" NOT NULL DEFAULT 'PENDING',
    "lastFetchedAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_extracts" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "page" TEXT,
    "article" TEXT,
    "language" TEXT NOT NULL DEFAULT 'fr',
    "unit" TEXT,
    "uncertainty" TEXT,
    "rightsInherited" BOOLEAN NOT NULL DEFAULT true,
    "rawContent" TEXT,
    "readable" BOOLEAN NOT NULL DEFAULT true,
    "requiresReview" BOOLEAN NOT NULL DEFAULT false,
    "invalidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_extracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_propositions" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "extractId" TEXT,
    "targetField" TEXT NOT NULL,
    "oldValue" TEXT,
    "newValue" TEXT NOT NULL,
    "justification" TEXT,
    "status" "DataPropositionStatus" NOT NULL DEFAULT 'PENDING',
    "validatedBy" TEXT,
    "validatedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_propositions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "data_sources_organizationId_fingerprint_key" ON "data_sources"("organizationId", "fingerprint");

-- AddForeignKey
ALTER TABLE "data_sources" ADD CONSTRAINT "data_sources_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_extracts" ADD CONSTRAINT "data_extracts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_extracts" ADD CONSTRAINT "data_extracts_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "data_sources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_propositions" ADD CONSTRAINT "data_propositions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_propositions" ADD CONSTRAINT "data_propositions_extractId_fkey" FOREIGN KEY ("extractId") REFERENCES "data_extracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
