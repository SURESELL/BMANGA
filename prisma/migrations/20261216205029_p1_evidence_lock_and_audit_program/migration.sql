-- CreateEnum
CREATE TYPE "AuditProgramStatus" AS ENUM ('DRAFT', 'APPROVED', 'ACTIVE', 'CLOSED');

-- AlterTable
ALTER TABLE "audits" ADD COLUMN     "conflictOfInterestDeclared" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "conflictOfInterestDeclaredAt" TIMESTAMP(3),
ADD COLUMN     "conflictOfInterestDeclaredBy" TEXT,
ADD COLUMN     "programId" TEXT;

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "previousVersionId" TEXT;

-- CreateTable
CREATE TABLE "audit_programs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "scope" TEXT,
    "riskCriteria" TEXT,
    "status" "AuditProgramStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audit_programs_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "audits" ADD CONSTRAINT "audits_programId_fkey" FOREIGN KEY ("programId") REFERENCES "audit_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_programs" ADD CONSTRAINT "audit_programs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_previousVersionId_fkey" FOREIGN KEY ("previousVersionId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
