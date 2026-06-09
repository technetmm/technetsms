-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TransferType" AS ENUM ('STUDENT', 'BULK', 'PROMOTION', 'MERGE', 'SPLIT');

-- CreateTable
CREATE TABLE "SectionTransfer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT,
    "studentId" TEXT NOT NULL,
    "fromSectionId" TEXT NOT NULL,
    "toSectionId" TEXT NOT NULL,
    "transferType" "TransferType" NOT NULL DEFAULT 'STUDENT',
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "notes" TEXT,
    "status" "TransferStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "createdById" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SectionTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SectionTransfer_tenantId_status_idx" ON "SectionTransfer"("tenantId", "status");

-- CreateIndex
CREATE INDEX "SectionTransfer_tenantId_effectiveDate_idx" ON "SectionTransfer"("tenantId", "effectiveDate");

-- CreateIndex
CREATE INDEX "SectionTransfer_studentId_idx" ON "SectionTransfer"("studentId");

-- CreateIndex
CREATE INDEX "SectionTransfer_fromSectionId_idx" ON "SectionTransfer"("fromSectionId");

-- CreateIndex
CREATE INDEX "SectionTransfer_toSectionId_idx" ON "SectionTransfer"("toSectionId");

-- CreateIndex
CREATE INDEX "SectionTransfer_createdById_idx" ON "SectionTransfer"("createdById");

-- CreateIndex
CREATE INDEX "SectionTransfer_approvedById_idx" ON "SectionTransfer"("approvedById");

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_fromSectionId_fkey" FOREIGN KEY ("fromSectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_toSectionId_fkey" FOREIGN KEY ("toSectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTransfer" ADD CONSTRAINT "SectionTransfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

