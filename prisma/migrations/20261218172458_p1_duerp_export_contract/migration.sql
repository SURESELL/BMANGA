-- AlterTable
ALTER TABLE "duerps" ADD COLUMN     "lastExportHash" TEXT,
ADD COLUMN     "lastExportedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "firstValueAchievedAt" TIMESTAMP(3);
