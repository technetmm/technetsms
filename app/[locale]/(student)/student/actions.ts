"use server";

import { UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/permissions";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import {
  buildTimetableGridRows,
  timetableExcelRows,
  timetableHeaders,
  timetablePdfRows,
} from "@/lib/export/timetable";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import {
  createTimetableNowContext,
  JS_DAY_TO_TIMETABLE_DAY,
} from "@/lib/timetable-highlight";

type StudentScope = {
  schoolId: string;
  userId: string;
  studentId: string | null;
  studentName: string | null;
  timeZone: string;
};

type ExportState = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64?: string;
};

function exportStamp(prefix: string) {
  return `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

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
  const todayContext = createTimetableNowContext(today, scope.timeZone);
  const nowInScope = new Date(
    today.toLocaleString("en-US", { timeZone: scope.timeZone }),
  );
  const todayKeyInScope = nowInScope.toISOString().slice(0, 10);
  const todayCancelDate = new Date(`${todayKeyInScope}T00:00:00.000Z`);

  const [
    enrollments,
    attendanceStats,
    invoices,
    notifications,
    timetables,
    replacementClasses,
  ] = await Promise.all([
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
        include: {
          enrollment: {
            include: {
              section: {
                include: {
                  class: { select: { name: true } },
                },
              },
            },
          },
        },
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
          dayOfWeek: todayContext.dayOfWeek,
          cancellations: {
            none: {
              cancelDate: todayCancelDate,
            },
          },
        },
        include: {
          section: {
            include: {
              class: { select: { name: true } },
              enrollments: { select: { student: { select: { name: true } } } },
              staffMappings: {
                include: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
        },
        orderBy: { startTime: "asc" },
      }),
      prisma.replacementClass.findMany({
        where: {
          schoolId: scope.schoolId,
          replacementDate: todayCancelDate,
          section: {
            enrollments: {
              some: {
                studentId: scope.studentId,
                schoolId: scope.schoolId,
              },
            },
          },
        },
        orderBy: { startTime: "asc" },
        select: {
          id: true,
          timetableId: true,
          originalDate: true,
          replacementDate: true,
          startTime: true,
          endTime: true,
          room: true,
          staff: { select: { name: true, gender: true } },
          section: {
            include: {
              class: { select: { name: true } },
              enrollments: { select: { student: { select: { name: true } } } },
              staffMappings: {
                include: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
        },
      }),
    ]);

  const attendanceSummary = attendanceStats.reduce(
    (acc, stat) => {
      acc[stat.status] = stat._count;
      return acc;
    },
    {} as Record<string, number>,
  );

  const replacementSlots = replacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek: todayContext.dayOfWeek,
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    room: replacement.room,
    staff: replacement.staff,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    timetableId: replacement.timetableId,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
  }));
  const todayScheduleSlots = [...timetables, ...replacementSlots].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  );

  return {
    enrollments,
    attendanceSummary,
    pendingFees: invoices,
    notifications,
    todayTimetable: todayScheduleSlots,
    timeZone: scope.timeZone,
  };
}

// Timetable Actions
export async function getStudentTimetable() {
  const scope = await getStudentScope();
  if (!scope.studentId) return null;
  const nowInScope = new Date(
    new Date().toLocaleString("en-US", { timeZone: scope.timeZone }),
  );
  const todayKeyInScope = nowInScope.toISOString().slice(0, 10);
  const todayCancelDate = new Date(`${todayKeyInScope}T00:00:00.000Z`);

  const [timetables, replacementClasses] = await Promise.all([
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
      },
      include: {
        section: {
          include: {
            class: { select: { name: true } },
            enrollments: { select: { student: { select: { name: true } } } },
            staffMappings: {
              select: {
                staff: { select: { name: true, gender: true } },
              },
            },
          },
        },
        cancellations: {
          where: { cancelDate: todayCancelDate },
          select: { id: true },
        },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    }),
    prisma.replacementClass.findMany({
      where: {
        schoolId: scope.schoolId,
        replacementDate: { gte: todayCancelDate },
        section: {
          enrollments: {
            some: {
              studentId: scope.studentId,
              schoolId: scope.schoolId,
            },
          },
        },
      },
      orderBy: [{ replacementDate: "asc" }, { startTime: "asc" }],
      select: {
        id: true,
        timetableId: true,
        originalDate: true,
        replacementDate: true,
        startTime: true,
        endTime: true,
        room: true,
        staff: { select: { name: true, gender: true } },
        section: {
          include: {
            class: { select: { name: true } },
            enrollments: { select: { student: { select: { name: true } } } },
            staffMappings: {
              select: {
                staff: { select: { name: true, gender: true } },
              },
            },
          },
        },
      },
    }),
  ]);
  const mappedTimetables = timetables.map(({ cancellations, ...slot }) => ({
    ...slot,
    isCancelled: cancellations.length > 0,
  }));
  const mappedReplacementSlots = replacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek:
      JS_DAY_TO_TIMETABLE_DAY[replacement.replacementDate.getUTCDay()] ?? "MON",
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    room: replacement.room,
    staff: replacement.staff,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    timetableId: replacement.timetableId,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
  }));

  return {
    timetables: [...mappedTimetables, ...mappedReplacementSlots],
    timeZone: scope.timeZone,
  };
}

export async function exportStudentTimetableToExcel(): Promise<ExportState> {
  const scope = await getStudentScope();
  const locale = await getLocale();
  if (!scope.studentId) {
    return { status: "error", message: "Student profile is not linked yet." };
  }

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
    select: {
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      section: {
        select: {
          name: true,
          class: { select: { name: true } },
        },
      },
      staff: {
        select: { name: true },
      },
    },
    orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { dayOfWeek: "asc" }],
  });

  const gridRows = buildTimetableGridRows(timetables, {
    includeStaffName: true,
  });
  const buffer = await buildExcelBuffer({
    sheetName: "Timetable",
    headers: timetableHeaders(),
    rows: timetableExcelRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`student-timetable-${scope.studentId}`)}.xlsx`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64,
  };
}

export async function exportStudentTimetableToPdf(): Promise<ExportState> {
  const scope = await getStudentScope();
  const locale = await getLocale();
  if (!scope.studentId) {
    return { status: "error", message: "Student profile is not linked yet." };
  }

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
    select: {
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      section: {
        select: {
          name: true,
          class: { select: { name: true } },
        },
      },
      staff: {
        select: { name: true },
      },
    },
    orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { dayOfWeek: "asc" }],
  });

  const gridRows = buildTimetableGridRows(timetables, {
    includeStaffName: true,
  });
  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: `Timetable - ${scope.studentName ?? "Student"}`,
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date())}`,
    headers: timetableHeaders(),
    rows: timetablePdfRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`student-timetable-${scope.studentId}`)}.pdf`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType: "application/pdf",
    base64,
  };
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

  const [invoices, technet] = await Promise.all([
    prisma.invoice.findMany({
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
    }),
    prisma.tenant.findUnique({
      where: {
        id: scope.schoolId,
      },
      select: {
        currency: true,
      },
    }),
  ]);

  return {
    invoices,
    timeZone: scope.timeZone,
    currency: technet?.currency || "MMK",
  };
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
