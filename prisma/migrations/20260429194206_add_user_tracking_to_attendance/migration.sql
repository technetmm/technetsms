-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "createdById" TEXT;

-- AlterTable
ALTER TABLE "StaffAttendance" ADD COLUMN     "createdById" TEXT;

-- CreateIndex
CREATE INDEX "Attendance_createdById_idx" ON "Attendance"("createdById");

-- CreateIndex
CREATE INDEX "StaffAttendance_createdById_idx" ON "StaffAttendance"("createdById");

-- AddForeignKey
ALTER TABLE "StaffAttendance" ADD CONSTRAINT "StaffAttendance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
