"use server";

import { UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma/client";
import { requireRole } from "@/lib/permissions";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";

type StudentScope = {
  schoolId: string;
  userId: string;
  studentId: string | null;
  studentName: string | null;
  timeZone: string;
};

async function getStudentScope(): Promise<StudentScope> {
  const session = await requireRole([UserRole.STUDENT]);
  const schoolId = session.user.schoolId;
  if (!schoolId) {
    return {
      schoolId: "",
      userId: session.user.id,
      studentId: null,
      studentName: null,
      timeZone: APP_TIME_ZONE,
    };
  }

  const [studentProfile, userProfile] = await Promise.all([
    prisma.student.findFirst({
      where: { userId: session.user.id, schoolId },
      select: { id: true, name: true },
    }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { timeZone: true },
    }),
  ]);

  return {
    schoolId,
    userId: session.user.id,
    studentId: studentProfile?.id ?? null,
    studentName: studentProfile?.name ?? null,
    timeZone: resolveEffectiveTimeZone(userProfile?.timeZone),
  };
}

export async function requireStudentAccess() {
  return getStudentScope();
}
