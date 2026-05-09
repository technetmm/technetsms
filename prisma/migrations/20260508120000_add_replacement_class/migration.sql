-- CreateTable
CREATE TABLE "ReplacementClass" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "timetableId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "originalDate" TIMESTAMP(3) NOT NULL,
    "replacementDate" TIMESTAMP(3) NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "room" TEXT,
    "remark" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReplacementClass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReplacementClass_timetableId_originalDate_key" ON "ReplacementClass"("timetableId", "originalDate");

-- CreateIndex
CREATE INDEX "ReplacementClass_schoolId_replacementDate_idx" ON "ReplacementClass"("schoolId", "replacementDate");

-- CreateIndex
CREATE INDEX "ReplacementClass_staffId_idx" ON "ReplacementClass"("staffId");

-- CreateIndex
CREATE INDEX "ReplacementClass_replacementDate_idx" ON "ReplacementClass"("replacementDate");

-- AddForeignKey
ALTER TABLE "ReplacementClass" ADD CONSTRAINT "ReplacementClass_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementClass" ADD CONSTRAINT "ReplacementClass_timetableId_fkey" FOREIGN KEY ("timetableId") REFERENCES "Timetable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementClass" ADD CONSTRAINT "ReplacementClass_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementClass" ADD CONSTRAINT "ReplacementClass_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplacementClass" ADD CONSTRAINT "ReplacementClass_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
