ALTER TABLE "Timetable"
ADD COLUMN "effectiveFrom" TIMESTAMP(3),
ADD COLUMN "effectiveTo" TIMESTAMP(3);

CREATE INDEX "Timetable_schoolId_effectiveFrom_effectiveTo_idx"
ON "Timetable"("schoolId", "effectiveFrom", "effectiveTo");
