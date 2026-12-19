-- CreateEnum
CREATE TYPE "SafetyObservationCategory" AS ENUM ('UNSAFE_CONDITION', 'UNSAFE_BEHAVIOR', 'NEAR_MISS', 'SUGGESTION', 'OTHER');

-- CreateEnum
CREATE TYPE "SafetyObservationStatus" AS ENUM ('OPEN', 'REVIEWED', 'ESCALATED', 'CLOSED');

-- CreateTable
CREATE TABLE "safety_observations" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "siteId" TEXT,
    "reportedById" TEXT,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "category" "SafetyObservationCategory" NOT NULL DEFAULT 'OTHER',
    "status" "SafetyObservationStatus" NOT NULL DEFAULT 'OPEN',
    "description" TEXT NOT NULL,
    "location" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewComment" TEXT,
    "escalatedIncidentId" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "safety_observations_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "safety_observations" ADD CONSTRAINT "safety_observations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_observations" ADD CONSTRAINT "safety_observations_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_observations" ADD CONSTRAINT "safety_observations_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_observations" ADD CONSTRAINT "safety_observations_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_observations" ADD CONSTRAINT "safety_observations_escalatedIncidentId_fkey" FOREIGN KEY ("escalatedIncidentId") REFERENCES "incidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
