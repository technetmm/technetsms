import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notifyPayrollGenerated } from "@/lib/notifications/school-notifications";

function monthStartUTC(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1));
}

function getDurationHours(startTime: string, endTime: string) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const durationMinutes =
    endHour * 60 + endMinute - (startHour * 60 + startMinute);
  return Math.max(0, durationMinutes / 60);
}

function toDayOfWeek(value: Date) {
  const dayMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
  return dayMap[value.getDay()];
}

function getIsoWeekKey(value: Date) {
  const date = new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${date.getUTCFullYear()}-${weekNo}`;
}

function previousMonthStartUTC(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
}

export async function generatePayrollForMonth(options?: {
  month?: Date;
  schoolId?: string;
}) {
  const month = monthStartUTC(
    options?.month ?? previousMonthStartUTC(new Date()),
  );
  const monthEndExclusive = new Date(
    Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1),
  );

  const staffMembers = await prisma.staff.findMany({
    where: {
      ...(options?.schoolId ? { schoolId: options.schoolId } : {}),
    },
    select: {
      id: true,
      schoolId: true,
      salaryRateType: true,
      salaryRate: true,
    },
  });

  let generated = 0;
  const generatedBySchool = new Map<string, number>();

  await prisma.$transaction(async (tx) => {
    for (const staff of staffMembers) {
      const timetables = await tx.timetable.findMany({
        where: { staffId: staff.id },
      });

      const attendanceRecords = await tx.staffAttendance.findMany({
        where: {
          staffId: staff.id,
          date: {
            gte: month,
            lt: monthEndExclusive,
          },
        },
      });

      let totalHours = 0;
      for (const attendance of attendanceRecords) {
        if (attendance.status !== "PRESENT") continue;

        const dayOfWeek = toDayOfWeek(attendance.date);
        const matchingTimetables = timetables.filter(
          (timetable) =>
            timetable.sectionId === attendance.sectionId &&
            timetable.dayOfWeek === dayOfWeek,
        );

        for (const timetable of matchingTimetables) {
          totalHours += getDurationHours(
            timetable.startTime,
            timetable.endTime,
          );
        }
      }

      let totalAmount = new Prisma.Decimal(0);
      if (staff.salaryRateType === "PER_HOUR") {
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0).mul(totalHours);
      } else if (staff.salaryRateType === "PER_SECTION") {
        const totalSections = attendanceRecords.filter(
          (attendance) => attendance.status === "PRESENT",
        ).length;
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0).mul(
          totalSections,
        );
      } else if (staff.salaryRateType === "PER_DAY") {
        const dayCount = new Set(
          attendanceRecords
            .filter((attendance) => attendance.status === "PRESENT")
            .map((attendance) => attendance.date.toISOString().slice(0, 10)),
        ).size;
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0).mul(dayCount);
      } else if (staff.salaryRateType === "PER_WEEK") {
        const weekCount = new Set(
          attendanceRecords
            .filter((attendance) => attendance.status === "PRESENT")
            .map((attendance) => getIsoWeekKey(attendance.date)),
        ).size;
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0).mul(weekCount);
      } else if (staff.salaryRateType === "PER_MONTH") {
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0);
      } else if (staff.salaryRateType === "PER_YEAR") {
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0).div(12);
      } else {
        totalAmount = new Prisma.Decimal(staff.salaryRate || 0);
      }

      await tx.payroll.upsert({
        where: { staffId_month: { staffId: staff.id, month } },
        create: {
          schoolId: staff.schoolId,
          staffId: staff.id,
          month,
          totalHours,
          totalAmount,
        },
        update: {
          totalHours,
          totalAmount,
        },
      });

      generated += 1;
      generatedBySchool.set(
        staff.schoolId,
        (generatedBySchool.get(staff.schoolId) ?? 0) + 1,
      );
    }
  });

  await Promise.all(
    Array.from(generatedBySchool.entries()).map(([schoolId, generatedCount]) =>
      notifyPayrollGenerated(prisma, {
        schoolId,
        month,
        generatedCount,
      }),
    ),
  );

  return {
    generated,
    month,
  };
}
