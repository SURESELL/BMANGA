-- CreateEnum
CREATE TYPE "ConsultationRequestStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ConsultationMeetingMode" AS ENUM ('VIDEO', 'PHONE', 'ON_SITE');

-- CreateTable
CREATE TABLE "consultation_requests" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "consultancyWorkspaceId" TEXT NOT NULL,
    "requestedByUserId" TEXT NOT NULL,
    "status" "ConsultationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "meetingMode" "ConsultationMeetingMode" NOT NULL,
    "proposedSlots" JSONB NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "context" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "respondedByUserId" TEXT,
    "respondedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consultation_requests_organizationId_idx" ON "consultation_requests"("organizationId");

-- CreateIndex
CREATE INDEX "consultation_requests_consultancyWorkspaceId_status_idx" ON "consultation_requests"("consultancyWorkspaceId", "status");

-- AddForeignKey
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_consultancyWorkspaceId_fkey" FOREIGN KEY ("consultancyWorkspaceId") REFERENCES "consultancy_workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultation_requests" ADD CONSTRAINT "consultation_requests_respondedByUserId_fkey" FOREIGN KEY ("respondedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
