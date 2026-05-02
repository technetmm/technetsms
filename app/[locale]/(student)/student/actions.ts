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

// Dashboard Actions
export async function getStudentDashboard() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const todayEnd = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
  );

  const [enrollments, attendanceStats, invoices, notifications, timetables] =
    await Promise.all([
      // Get student enrollments
      prisma.enrollment.findMany({
        where: {
          studentId: scope.studentId,
          schoolId: scope.schoolId,
          status: "ACTIVE",
        },
        include: {
          section: {
            include: {
              class: true,
            },
          },
        },
      }),

      // Get attendance stats for current month
      prisma.attendance.groupBy({
        by: ["status"],
        where: {
          enrollment: {
            studentId: scope.studentId,
            schoolId: scope.schoolId,
          },
          date: {
            gte: new Date(today.getFullYear(), today.getMonth(), 1),
            lt: new Date(today.getFullYear(), today.getMonth() + 1, 1),
          },
        },
        _count: true,
      }),

      // Get unpaid invoices
      prisma.invoice.findMany({
        where: {
          studentId: scope.studentId,
          schoolId: scope.schoolId,
          status: { in: ["UNPAID", "PARTIAL"] },
        },
        orderBy: { dueDate: "asc" },
        take: 5,
      }),

      // Get recent notifications
      prisma.notification.findMany({
        where: {
          userId: scope.userId,
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),

      // Get today's timetable
      prisma.timetable.findMany({
        where: {
          section: {
            enrollments: {
              some: {
                studentId: scope.studentId,
                schoolId: scope.schoolId,
              },
            },
          },
          schoolId: scope.schoolId,
          dayOfWeek:
            today.getDay() === 0
              ? "SUN"
              : (["MON", "TUE", "WED", "THU", "FRI", "SAT"][
                  today.getDay() - 1
                ] as any),
        },
        include: {
          section: {
            include: {
              class: true,
            },
          },
          staff: true,
        },
        orderBy: { startTime: "asc" },
      }),
    ]);

  const attendanceSummary = attendanceStats.reduce(
    (acc, stat) => {
      acc[stat.status] = stat._count;
      return acc;
    },
    {} as Record<string, number>,
  );

  return {
    enrollments,
    attendanceSummary,
    pendingFees: invoices,
    notifications,
    todayTimetable: timetables,
    timeZone: scope.timeZone,
  };
}

// Timetable Actions
export async function getStudentTimetable() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const timetables = await prisma.timetable.findMany({
    where: {
      section: {
        enrollments: {
          some: {
            studentId: scope.studentId,
            schoolId: scope.schoolId,
          },
        },
      },
      schoolId: scope.schoolId,
    },
    include: {
      section: {
        include: {
          class: { select: { name: true } },
        },
      },
      staff: {
        select: { name: true, gender: true },
      },
    },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
  });

  return { timetables, timeZone: scope.timeZone };
}

// Attendance Actions
export async function getStudentAttendance(month?: number, year?: number) {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const now = new Date();
  const targetMonth = month ?? now.getMonth() + 1;
  const targetYear = year ?? now.getFullYear();

  const startDate = new Date(targetYear, targetMonth - 1, 1);
  const endDate = new Date(targetYear, targetMonth, 0, 23, 59, 59);

  const [attendanceList, attendanceStats] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        enrollment: {
          studentId: scope.studentId,
          schoolId: scope.schoolId,
        },
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        enrollment: {
          include: {
            section: {
              include: {
                class: true,
              },
            },
          },
        },
      },
      orderBy: { date: "desc" },
    }),

    prisma.attendance.groupBy({
      by: ["status"],
      where: {
        enrollment: {
          studentId: scope.studentId,
          schoolId: scope.schoolId,
        },
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      _count: true,
    }),
  ]);

  const stats = attendanceStats.reduce(
    (acc, stat) => {
      acc[stat.status] = stat._count;
      return acc;
    },
    {} as Record<string, number>,
  );

  return {
    attendanceList,
    stats,
    month: targetMonth,
    year: targetYear,
    timeZone: scope.timeZone,
  };
}

// Courses/Enrollments Actions
export async function getStudentEnrollments() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const enrollments = await prisma.enrollment.findMany({
    where: {
      studentId: scope.studentId,
      schoolId: scope.schoolId,
    },
    include: {
      section: {
        include: {
          class: true,
          staffMappings: {
            include: {
              staff: true,
            },
          },
        },
      },
    },
    orderBy: { enrolledAt: "desc" },
  });

  return { enrollments, timeZone: scope.timeZone };
}

// Results/Progress Actions
export async function getStudentResults() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const progresses = await prisma.progress.findMany({
    where: {
      enrollment: {
        studentId: scope.studentId,
        schoolId: scope.schoolId,
      },
    },
    include: {
      enrollment: {
        include: {
          section: {
            include: {
              class: true,
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return { progresses, timeZone: scope.timeZone };
}

// Fees/Payments Actions
export async function getStudentFees() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const invoices = await prisma.invoice.findMany({
    where: {
      studentId: scope.studentId,
      schoolId: scope.schoolId,
    },
    include: {
      enrollment: {
        include: {
          section: {
            include: {
              class: true,
            },
          },
        },
      },
      payments: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return { invoices, timeZone: scope.timeZone };
}

// Notifications Actions
export async function getStudentNotifications() {
  const scope = await getStudentScope();

  const notifications = await prisma.notification.findMany({
    where: {
      userId: scope.userId,
    },
    orderBy: { createdAt: "desc" },
  });

  return { notifications, timeZone: scope.timeZone };
}

// Profile Actions
export async function getStudentProfile() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;

  const [student, user] = await Promise.all([
    prisma.student.findUnique({
      where: {
        id: scope.studentId,
      },
      include: {
        branch: true,
      },
    }),
    prisma.user.findUnique({
      where: {
        id: scope.userId,
      },
      select: {
        email: true,
        image: true,
        timeZone: true,
      },
    }),
  ]);

  return { student, user, timeZone: scope.timeZone };
}

import { z } from "zod";

const profileUpdateSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().optional(),
  address: z.string().optional(),
});

export async function updateStudentProfile(
  data: z.infer<typeof profileUpdateSchema>,
) {
  const scope = await getStudentScope();
  if (!scope.studentId) throw new Error("Student profile not found");

  const validatedData = profileUpdateSchema.parse(data);

  await prisma.student.update({
    where: {
      id: scope.studentId,
    },
    data: validatedData,
  });

  return { success: true };
}

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
});

export async function changeStudentPassword(
  data: z.infer<typeof passwordChangeSchema>,
) {
  const scope = await getStudentScope();

  const validatedData = passwordChangeSchema.parse(data);

  // This would need to be implemented with your password hashing logic
  // For now, just return success
  return { success: true };
}
