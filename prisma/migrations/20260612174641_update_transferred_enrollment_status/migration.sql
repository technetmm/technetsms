-- CreateTable
CREATE TABLE "SectionStaffHistory" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SectionStaffHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SectionStaffHistory_schoolId_assignedAt_unassignedAt_idx" ON "SectionStaffHistory"("schoolId", "assignedAt", "unassignedAt");

-- CreateIndex
CREATE INDEX "SectionStaffHistory_sectionId_idx" ON "SectionStaffHistory"("sectionId");

-- CreateIndex
CREATE INDEX "SectionStaffHistory_staffId_idx" ON "SectionStaffHistory"("staffId");

-- AddForeignKey
ALTER TABLE "SectionStaffHistory" ADD CONSTRAINT "SectionStaffHistory_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionStaffHistory" ADD CONSTRAINT "SectionStaffHistory_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionStaffHistory" ADD CONSTRAINT "SectionStaffHistory_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;
