-- CreateEnum
CREATE TYPE "DataContentOrigin" AS ENUM ('HUMAN', 'AI');

-- AlterTable
ALTER TABLE "data_extracts" ADD COLUMN     "aiModel" TEXT,
ADD COLUMN     "origin" "DataContentOrigin" NOT NULL DEFAULT 'HUMAN';

-- AlterTable
ALTER TABLE "data_propositions" ADD COLUMN     "origin" "DataContentOrigin" NOT NULL DEFAULT 'HUMAN';

-- AlterTable
ALTER TABLE "data_sources" ADD COLUMN     "fileMimeType" TEXT,
ADD COLUMN     "filePathname" TEXT,
ADD COLUMN     "fileSize" INTEGER;
