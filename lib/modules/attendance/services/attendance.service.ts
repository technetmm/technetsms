import {
  AttendanceCorrectionTarget,
  AttendanceStatus,
  ClassSessionStatus,
} from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { logAction } from "@/lib/audit-log";
import { emitDomainEvent } from "@/lib/modules/events/domain-events";
import { findOperationalSessionForAttendance } from "@/lib/modules/sessions/services/class-session.service";
import { startOfUtcDay } from "@/lib/modules/timezone/timezone.service";

function assertAttendanceCanChange(
  session: {
  id: string;
  status: ClassSessionStatus;
  lockedAt: Date | null;
  },
  status: AttendanceStatus,
) {
  if (session.lockedAt) {
    throw new Error("Attendance is locked for this class session.");
  }
  if (session.status === ClassSessionStatus.CANCELLED) {
    if (status === AttendanceStatus.LEAVE) return;
    throw new Error("Cancelled sessions can only be marked as leave.");
  }
  if (session.status === ClassSessionStatus.COMPLETED) {
    throw new Error("Use an admin correction for completed or cancelled sessions.");
  }
}

export async function markStudentAttendanceForSession(
  db: PrismaClient,
  input: {
    schoolId: string;
    enrollmentId: string;
    classSessionId: string;
    status: AttendanceStatus;
    remark?: string | null;
    actorId?: string | null;
  },
) {
  const session = await db.classSession.findFirst({
    where: { id: input.classSessionId, schoolId: input.schoolId },
    select: { id: true, status: true, lockedAt: true, sessionDate: true },
  });
  if (!session) throw new Error("Class session not found.");
  assertAttendanceCanChange(session, input.status);

  const attendance = await db.attendance.upsert({
    where: {
      classSessionId_enrollmentId: {
        classSessionId: input.classSessionId,
        enrollmentId: input.enrollmentId,
      },
    },
    create: {
      schoolId: input.schoolId,
      enrollmentId: input.enrollmentId,
      classSessionId: input.classSessionId,
      date: session.sessionDate,
      status: input.status,
      remark: input.remark,
      createdById: input.actorId ?? null,
    },
    update: {
      status: input.status,
      remark: input.remark,
      createdById: input.actorId ?? null,
    },
  });

  await logAction({
    action: "MARK",
    entity: "Attendance",
    entityId: attendance.id,
    schoolId: input.schoolId,
    userId: input.actorId,
    metadata: { classSessionId: input.classSessionId, status: input.status },
  });
  await emitDomainEvent("attendance.marked", {
    schoolId: input.schoolId,
    actorId: input.actorId,
    entityId: attendance.id,
    classSessionId: input.classSessionId,
  });

  return attendance;
}

export async function markStudentAttendanceFromLegacyInput(
  db: PrismaClient,
  input: {
    schoolId: string;
    studentId: string;
    sectionId: string;
    date: Date;
    status: AttendanceStatus;
    remark?: string | null;
    actorId?: string | null;
  },
) {
  const enrollment = await db.enrollment.findFirst({
    where: {
      schoolId: input.schoolId,
      studentId: input.studentId,
      sectionId: input.sectionId,
      status: { in: ["ACTIVE", "TRANSFERRED"] },
    },
    select: { id: true },
  });
  if (!enrollment) {
    throw new Error("No active enrollment found for the selected student and section.");
  }

  const session = await findOperationalSessionForAttendance(db, {
    schoolId: input.schoolId,
    sectionId: input.sectionId,
    date: input.date,
  });
  if (!session) {
    throw new Error("No class session exists for the selected date.");
  }
  if (
    session.status === ClassSessionStatus.CANCELLED &&
    input.status !== AttendanceStatus.LEAVE
  ) {
    throw new Error("Cancelled sessions can only be marked as leave.");
  }

  return markStudentAttendanceForSession(db, {
    schoolId: input.schoolId,
    enrollmentId: enrollment.id,
    classSessionId: session.id,
    status: input.status,
    remark: input.remark,
    actorId: input.actorId,
  });
}

export async function markStaffAttendanceFromLegacyInput(
  db: PrismaClient,
  input: {
    schoolId: string;
    staffId: string;
    sectionId: string;
    date: Date;
    status: AttendanceStatus;
    remark?: string | null;
    actorId?: string | null;
  },
) {
  const session = await findOperationalSessionForAttendance(db, {
    schoolId: input.schoolId,
    sectionId: input.sectionId,
    staffId: input.staffId,
    date: input.date,
  });
  if (!session) {
    throw new Error("No class session exists for the selected date.");
  }
  if (
    session.status === ClassSessionStatus.CANCELLED &&
    input.status !== AttendanceStatus.LEAVE
  ) {
    throw new Error("Cancelled sessions can only be marked as leave.");
  }
  assertAttendanceCanChange(session, input.status);

  const staffAttendance = await db.staffAttendance.upsert({
    where: {
      classSessionId_staffId: {
        classSessionId: session.id,
        staffId: input.staffId,
      },
    },
    create: {
      schoolId: input.schoolId,
      staffId: input.staffId,
      sectionId: input.sectionId,
      classSessionId: session.id,
      date: startOfUtcDay(input.date),
      status: input.status,
      remark: input.remark,
      createdById: input.actorId ?? null,
    },
    update: {
      status: input.status,
      remark: input.remark,
      createdById: input.actorId ?? null,
    },
  });

  await logAction({
    action: "MARK",
    entity: "StaffAttendance",
    entityId: staffAttendance.id,
    schoolId: input.schoolId,
    userId: input.actorId,
    metadata: { classSessionId: session.id, status: input.status },
  });
  await emitDomainEvent("attendance.marked", {
    schoolId: input.schoolId,
    actorId: input.actorId,
    entityId: staffAttendance.id,
    classSessionId: session.id,
    target: "STAFF",
  });

  return staffAttendance;
}

export async function correctStudentAttendance(
  db: PrismaClient,
  input: {
    schoolId: string;
    attendanceId: string;
    status: AttendanceStatus;
    remark?: string | null;
    reason?: string | null;
    actorId?: string | null;
  },
) {
  const existing = await db.attendance.findFirst({
    where: { id: input.attendanceId, schoolId: input.schoolId },
    select: { id: true, status: true, classSessionId: true },
  });
  if (!existing) throw new Error("Attendance record not found.");

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.attendance.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        remark: input.remark ?? null,
        createdById: input.actorId ?? null,
      },
    });
    await tx.attendanceCorrection.create({
      data: {
        schoolId: input.schoolId,
        classSessionId: existing.classSessionId,
        target: AttendanceCorrectionTarget.STUDENT,
        attendanceId: existing.id,
        previousStatus: existing.status,
        newStatus: input.status,
        reason: input.reason ?? input.remark ?? null,
        correctedByUserId: input.actorId ?? null,
      },
    });
    return row;
  });

  await logAction({
    action: "CORRECT",
    entity: "Attendance",
    entityId: updated.id,
    schoolId: input.schoolId,
    userId: input.actorId,
    metadata: { from: existing.status, to: input.status },
  });
  await emitDomainEvent("attendance.corrected", {
    schoolId: input.schoolId,
    actorId: input.actorId,
    entityId: updated.id,
  });

  return updated;
}

export async function correctStaffAttendance(
  db: PrismaClient,
  input: {
    schoolId: string;
    attendanceId: string;
    status: AttendanceStatus;
    remark?: string | null;
    reason?: string | null;
    actorId?: string | null;
  },
) {
  const existing = await db.staffAttendance.findFirst({
    where: { id: input.attendanceId, schoolId: input.schoolId },
    select: { id: true, status: true, classSessionId: true },
  });
  if (!existing) throw new Error("Attendance record not found.");

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.staffAttendance.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        remark: input.remark ?? null,
        createdById: input.actorId ?? null,
      },
    });
    await tx.attendanceCorrection.create({
      data: {
        schoolId: input.schoolId,
        classSessionId: existing.classSessionId,
        target: AttendanceCorrectionTarget.STAFF,
        staffAttendanceId: existing.id,
        previousStatus: existing.status,
        newStatus: input.status,
        reason: input.reason ?? input.remark ?? null,
        correctedByUserId: input.actorId ?? null,
      },
    });
    return row;
  });

  await logAction({
    action: "CORRECT",
    entity: "StaffAttendance",
    entityId: updated.id,
    schoolId: input.schoolId,
    userId: input.actorId,
    metadata: { from: existing.status, to: input.status },
  });
  await emitDomainEvent("attendance.corrected", {
    schoolId: input.schoolId,
    actorId: input.actorId,
    entityId: updated.id,
    target: "STAFF",
  });

  return updated;
}
