-- Operational consistency foundation: concrete class sessions, immutable
-- correction/snapshot records, and backward-compatible links from legacy rows.

CREATE TYPE "ClassSessionStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'RESCHEDULED');
CREATE TYPE "ClassSessionSource" AS ENUM ('TIMETABLE', 'REPLACEMENT', 'MAKEUP', 'MANUAL', 'LEGACY_BACKFILL');
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'GENERATED', 'APPROVED', 'PAID', 'VOIDED');
CREATE TYPE "AttendanceCorrectionTarget" AS ENUM ('STUDENT', 'STAFF');

CREATE TABLE "ClassSession" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "branchId" TEXT,
  "timetableId" TEXT,
  "sectionId" TEXT NOT NULL,
  "scheduledStaffId" TEXT NOT NULL,
  "actualStaffId" TEXT,
  "sessionDate" TIMESTAMP(3) NOT NULL,
  "startAt" TIMESTAMP(3) NOT NULL,
  "endAt" TIMESTAMP(3) NOT NULL,
  "status" "ClassSessionStatus" NOT NULL DEFAULT 'SCHEDULED',
  "source" "ClassSessionSource" NOT NULL DEFAULT 'TIMETABLE',
  "cancellationReason" TEXT,
  "completedAt" TIMESTAMP(3),
  "lockedAt" TIMESTAMP(3),
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClassSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollRun" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "month" TIMESTAMP(3) NOT NULL,
  "status" "PayrollRunStatus" NOT NULL DEFAULT 'GENERATED',
  "totalHours" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "totalAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "generatedByUserId" TEXT,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollSnapshot" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "payrollRunId" TEXT NOT NULL,
  "staffId" TEXT NOT NULL,
  "classSessionId" TEXT,
  "hours" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "rateType" "SalaryRateType" NOT NULL,
  "rate" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
  "currency" "Currency" NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PayrollSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AttendanceCorrection" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "classSessionId" TEXT,
  "target" "AttendanceCorrectionTarget" NOT NULL,
  "attendanceId" TEXT,
  "staffAttendanceId" TEXT,
  "previousStatus" "AttendanceStatus",
  "newStatus" "AttendanceStatus" NOT NULL,
  "reason" TEXT,
  "correctedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AttendanceCorrection_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Attendance" ADD COLUMN "classSessionId" TEXT;
ALTER TABLE "StaffAttendance" ADD COLUMN "classSessionId" TEXT;

CREATE UNIQUE INDEX "ClassSession_schoolId_timetableId_sessionDate_source_key" ON "ClassSession"("schoolId", "timetableId", "sessionDate", "source");
CREATE INDEX "ClassSession_schoolId_sessionDate_idx" ON "ClassSession"("schoolId", "sessionDate");
CREATE INDEX "ClassSession_schoolId_status_startAt_idx" ON "ClassSession"("schoolId", "status", "startAt");
CREATE INDEX "ClassSession_sectionId_sessionDate_idx" ON "ClassSession"("sectionId", "sessionDate");
CREATE INDEX "ClassSession_scheduledStaffId_sessionDate_idx" ON "ClassSession"("scheduledStaffId", "sessionDate");
CREATE INDEX "ClassSession_actualStaffId_sessionDate_idx" ON "ClassSession"("actualStaffId", "sessionDate");
CREATE INDEX "ClassSession_timetableId_idx" ON "ClassSession"("timetableId");

CREATE UNIQUE INDEX "Attendance_classSessionId_enrollmentId_key" ON "Attendance"("classSessionId", "enrollmentId");
CREATE INDEX "Attendance_classSessionId_idx" ON "Attendance"("classSessionId");
CREATE UNIQUE INDEX "StaffAttendance_classSessionId_staffId_key" ON "StaffAttendance"("classSessionId", "staffId");
CREATE INDEX "StaffAttendance_classSessionId_idx" ON "StaffAttendance"("classSessionId");

CREATE UNIQUE INDEX "PayrollRun_schoolId_month_key" ON "PayrollRun"("schoolId", "month");
CREATE INDEX "PayrollRun_schoolId_status_idx" ON "PayrollRun"("schoolId", "status");
CREATE INDEX "PayrollRun_month_idx" ON "PayrollRun"("month");
CREATE INDEX "PayrollRun_generatedByUserId_idx" ON "PayrollRun"("generatedByUserId");

CREATE UNIQUE INDEX "PayrollSnapshot_payrollRunId_staffId_classSessionId_key" ON "PayrollSnapshot"("payrollRunId", "staffId", "classSessionId");
CREATE INDEX "PayrollSnapshot_schoolId_idx" ON "PayrollSnapshot"("schoolId");
CREATE INDEX "PayrollSnapshot_payrollRunId_idx" ON "PayrollSnapshot"("payrollRunId");
CREATE INDEX "PayrollSnapshot_staffId_idx" ON "PayrollSnapshot"("staffId");
CREATE INDEX "PayrollSnapshot_classSessionId_idx" ON "PayrollSnapshot"("classSessionId");

CREATE INDEX "AttendanceCorrection_schoolId_createdAt_idx" ON "AttendanceCorrection"("schoolId", "createdAt");
CREATE INDEX "AttendanceCorrection_classSessionId_idx" ON "AttendanceCorrection"("classSessionId");
CREATE INDEX "AttendanceCorrection_attendanceId_idx" ON "AttendanceCorrection"("attendanceId");
CREATE INDEX "AttendanceCorrection_staffAttendanceId_idx" ON "AttendanceCorrection"("staffAttendanceId");
CREATE INDEX "AttendanceCorrection_correctedByUserId_idx" ON "AttendanceCorrection"("correctedByUserId");

ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_timetableId_fkey" FOREIGN KEY ("timetableId") REFERENCES "Timetable"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_scheduledStaffId_fkey" FOREIGN KEY ("scheduledStaffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_actualStaffId_fkey" FOREIGN KEY ("actualStaffId") REFERENCES "Staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClassSession" ADD CONSTRAINT "ClassSession_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PayrollSnapshot" ADD CONSTRAINT "PayrollSnapshot_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayrollSnapshot" ADD CONSTRAINT "PayrollSnapshot_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollSnapshot" ADD CONSTRAINT "PayrollSnapshot_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PayrollSnapshot" ADD CONSTRAINT "PayrollSnapshot_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_classSessionId_fkey" FOREIGN KEY ("classSessionId") REFERENCES "ClassSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_correctedByUserId_fkey" FOREIGN KEY ("correctedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
