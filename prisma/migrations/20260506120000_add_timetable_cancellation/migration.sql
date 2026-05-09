CREATE TABLE "TimetableCancellation" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "timetableId" TEXT NOT NULL,
  "cancelDate" TIMESTAMP(3) NOT NULL,
  "reason" TEXT,
  "cancelledByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "TimetableCancellation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TimetableCancellation_timetableId_cancelDate_key"
  ON "TimetableCancellation"("timetableId", "cancelDate");

CREATE INDEX "TimetableCancellation_schoolId_cancelDate_idx"
  ON "TimetableCancellation"("schoolId", "cancelDate");

CREATE INDEX "TimetableCancellation_cancelledByUserId_idx"
  ON "TimetableCancellation"("cancelledByUserId");

ALTER TABLE "TimetableCancellation"
  ADD CONSTRAINT "TimetableCancellation_schoolId_fkey"
  FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TimetableCancellation"
  ADD CONSTRAINT "TimetableCancellation_timetableId_fkey"
  FOREIGN KEY ("timetableId") REFERENCES "Timetable"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TimetableCancellation"
  ADD CONSTRAINT "TimetableCancellation_cancelledByUserId_fkey"
  FOREIGN KEY ("cancelledByUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
