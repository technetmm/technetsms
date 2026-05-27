-- CreateEnum
CREATE TYPE "ClassActionType" AS ENUM ('CANCEL', 'UNDO_CANCEL', 'REPLACEMENT', 'DELETE_REPLACEMENT');

-- CreateEnum
CREATE TYPE "ClassActionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "ClassActionRequest" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "type" "ClassActionType" NOT NULL,
    "status" "ClassActionStatus" NOT NULL DEFAULT 'PENDING',
    "timetableId" TEXT NOT NULL,
    "reason" TEXT,
    "cancelDate" TIMESTAMP(3),
    "originalDate" TIMESTAMP(3),
    "replacementDate" TIMESTAMP(3),
    "startTime" TEXT,
    "endTime" TEXT,
    "room" TEXT,
    "replacementClassId" TEXT,
    "requestedByUserId" TEXT NOT NULL,
    "reviewedByUserId" TEXT,
    "reviewRemark" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassActionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassActionRequest_schoolId_status_idx" ON "ClassActionRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "ClassActionRequest_requestedByUserId_idx" ON "ClassActionRequest"("requestedByUserId");

-- CreateIndex
CREATE INDEX "ClassActionRequest_timetableId_idx" ON "ClassActionRequest"("timetableId");

-- AddForeignKey
ALTER TABLE "ClassActionRequest" ADD CONSTRAINT "ClassActionRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassActionRequest" ADD CONSTRAINT "ClassActionRequest_timetableId_fkey" FOREIGN KEY ("timetableId") REFERENCES "Timetable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassActionRequest" ADD CONSTRAINT "ClassActionRequest_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassActionRequest" ADD CONSTRAINT "ClassActionRequest_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
