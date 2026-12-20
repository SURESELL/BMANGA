-- CreateEnum
CREATE TYPE "ChemicalProductStatus" AS ENUM ('ACTIVE', 'SUBSTITUTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "ChemicalPhysicalState" AS ENUM ('SOLID', 'LIQUID', 'GAS', 'AEROSOL', 'OTHER');

-- CreateEnum
CREATE TYPE "ExposureRoute" AS ENUM ('INHALATION', 'SKIN_CONTACT', 'INGESTION', 'EYE_CONTACT', 'OTHER');

-- CreateEnum
CREATE TYPE "ChemicalRiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "SubstitutionConclusion" AS ENUM ('NOT_POSSIBLE', 'PLANNED', 'SUBSTITUTED');

-- CreateTable
CREATE TABLE "chemical_products" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "siteId" TEXT,
    "name" TEXT NOT NULL,
    "casNumber" TEXT,
    "supplier" TEXT,
    "physicalState" "ChemicalPhysicalState" NOT NULL DEFAULT 'OTHER',
    "hazardStatements" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "quantity" DOUBLE PRECISION,
    "quantityUnit" TEXT,
    "storageLocation" TEXT,
    "status" "ChemicalProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chemical_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "safety_data_sheets" (
    "id" TEXT NOT NULL,
    "chemicalProductId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileSize" INTEGER,
    "mimeType" TEXT,
    "issueDate" TIMESTAMP(3),
    "language" TEXT NOT NULL DEFAULT 'fr',
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "safety_data_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exposure_assessments" (
    "id" TEXT NOT NULL,
    "chemicalProductId" TEXT NOT NULL,
    "assessedById" TEXT,
    "assessmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exposureRoute" "ExposureRoute" NOT NULL DEFAULT 'OTHER',
    "exposedWorkersCount" INTEGER,
    "controlMeasures" TEXT,
    "riskLevel" "ChemicalRiskLevel" NOT NULL DEFAULT 'MEDIUM',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exposure_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "substitution_reviews" (
    "id" TEXT NOT NULL,
    "chemicalProductId" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "alternativesConsidered" TEXT,
    "conclusion" "SubstitutionConclusion" NOT NULL DEFAULT 'NOT_POSSIBLE',
    "substituteProduct" TEXT,
    "justification" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "substitution_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "safety_data_sheets_chemicalProductId_version_key" ON "safety_data_sheets"("chemicalProductId", "version");

-- AddForeignKey
ALTER TABLE "chemical_products" ADD CONSTRAINT "chemical_products_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chemical_products" ADD CONSTRAINT "chemical_products_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "safety_data_sheets" ADD CONSTRAINT "safety_data_sheets_chemicalProductId_fkey" FOREIGN KEY ("chemicalProductId") REFERENCES "chemical_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exposure_assessments" ADD CONSTRAINT "exposure_assessments_chemicalProductId_fkey" FOREIGN KEY ("chemicalProductId") REFERENCES "chemical_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exposure_assessments" ADD CONSTRAINT "exposure_assessments_assessedById_fkey" FOREIGN KEY ("assessedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "substitution_reviews" ADD CONSTRAINT "substitution_reviews_chemicalProductId_fkey" FOREIGN KEY ("chemicalProductId") REFERENCES "chemical_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "substitution_reviews" ADD CONSTRAINT "substitution_reviews_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
