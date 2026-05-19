"use server";

import { revalidateLocalizedPath } from "@/lib/revalidate";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { formDataToObject } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { payrollGenerateSchema } from "@/lib/validators";
import { containsInsensitive } from "@/lib/table-filters";
import { z } from "zod";
import { logAction } from "@/lib/audit-log";
import { notifyPayrollGenerated } from "@/lib/notifications/school-notifications";

export type PayrollActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export type PayrollTableFilters = {
  q?: string;
  monthFrom?: Date;
  monthTo?: Date;
  totalMin?: number;
  totalMax?: number;
};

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

export async function getPayrolls() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.payroll.findMany({
    where: { schoolId },
    orderBy: [{ month: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      month: true,
      totalHours: true,
      totalAmount: true,
      tenant: { select: { currency: true } },
      staff: { select: { id: true, name: true } },
      createdAt: true,
      adjustments: {
        select: {
          adjustmentAmount: true,
          adjustmentReason: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function getPaginatedPayrolls({
  page,
  filters,
}: {
  page: number;
  filters?: PayrollTableFilters;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Record<string, unknown> = { schoolId };

  if (filters?.monthFrom || filters?.monthTo) {
    where.month = {
      ...(filters.monthFrom ? { gte: filters.monthFrom } : {}),
      ...(filters.monthTo ? { lte: filters.monthTo } : {}),
    };
  }

  if (filters?.totalMin != null || filters?.totalMax != null) {
    where.totalAmount = {
      ...(filters.totalMin != null ? { gte: filters.totalMin } : {}),
      ...(filters.totalMax != null ? { lte: filters.totalMax } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [{ staff: { name: containsInsensitive(filters.q) } }];
  }

  return paginateQuery({
    page,
    count: () => prisma.payroll.count({ where }),
    query: ({ skip, take }) =>
      prisma.payroll.findMany({
        where,
        orderBy: [{ month: "desc" }, { createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          month: true,
          totalHours: true,
          totalAmount: true,
          tenant: { select: { currency: true } },
          staff: { select: { id: true, name: true, salaryCurrency: true } },
          createdAt: true,
          adjustments: {
            select: {
              adjustmentAmount: true,
              adjustmentReason: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          },
        },
      }),
  });
}

export async function generatePayroll(
  _prev: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = payrollGenerateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const month = monthStartUTC(parsed.data.month);

  const staffMembers = await prisma.staff.findMany({
    where: { schoolId },
    select: {
      id: true,
      salaryRateType: true,
      salaryRate: true,
    },
  });

  let generated = 0;

  await prisma.$transaction(async (tx) => {
    for (const staff of staffMembers) {
      // Get all timetables for the staff member to calculate their scheduled hours
      const timetables = await tx.timetable.findMany({
        where: {
          schoolId,
          staffId: staff.id,
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: month } }],
        },
        include: { section: true },
      });

      // Get attendance records for the month
      const attendanceRecords = await tx.staffAttendance.findMany({
        where: {
          staffId: staff.id,
          date: {
            gte: month,
            lt: new Date(month.getFullYear(), month.getMonth() + 1, 1),
          },
        },
      });

      // Calculate total hours worked by present attendance records only.
      let totalHours = 0;
      for (const attendance of attendanceRecords) {
        if (attendance.status !== "PRESENT") continue;

        const dayOfWeek = toDayOfWeek(attendance.date);
        const matchingTimetables = timetables.filter(
          (timetable) =>
            timetable.sectionId === attendance.sectionId &&
            timetable.dayOfWeek === dayOfWeek &&
            (!timetable.effectiveFrom ||
              timetable.effectiveFrom <= attendance.date) &&
            (!timetable.effectiveTo || timetable.effectiveTo >= attendance.date),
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
          schoolId,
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
    }
  });

  await notifyPayrollGenerated(prisma, {
    schoolId,
    month,
    generatedCount: generated,
  });

  revalidateLocalizedPath("/school/payroll");
  return {
    status: "success",
    message: "Payroll generated.",
    msgID: Date.now(),
  };
}

const adjustPayrollSchema = z.object({
  payrollId: z.string().min(1, "Payroll ID is required."),
  adjustmentAmount: z.string().min(1, "Adjustment amount is required."),
  adjustmentReason: z.string().optional(),
});

export async function adjustPayroll(
  _prevState: PayrollActionState,
  formData: FormData,
): Promise<PayrollActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = adjustPayrollSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const payroll = await prisma.payroll.findFirst({
    where: { id: parsed.data.payrollId, schoolId },
    select: { id: true, totalAmount: true, staffId: true, month: true },
  });

  if (!payroll) {
    return {
      status: "error",
      message: "Payroll record not found.",
      msgID: Date.now(),
    };
  }

  try {
    const currentAmount = payroll.totalAmount;
    const adjustment = new Prisma.Decimal(parsed.data.adjustmentAmount);
    const newAmount = currentAmount.add(adjustment);

    await prisma.payroll.update({
      where: { id: parsed.data.payrollId },
      data: { totalAmount: newAmount },
    });

    // Create payroll adjustment record
    await prisma.payrollAdjustment.create({
      data: {
        payrollId: parsed.data.payrollId,
        adjustmentAmount: adjustment,
        adjustmentReason: parsed.data.adjustmentReason || "",
        schoolId,
      },
    });

    await logAction({
      action: "UPDATE",
      entity: "Payroll",
      entityId: payroll.id,
      schoolId,
      metadata: {
        field: "adjustment",
        adjustmentAmount: parsed.data.adjustmentAmount,
        adjustmentReason: parsed.data.adjustmentReason,
      },
    });
  } catch (error) {
    console.error("adjustPayroll failed", error);
    return {
      status: "error",
      message: "Unable to adjust payroll.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/payroll");
  return {
    status: "success",
    message: "Payroll adjusted successfully.",
    msgID: Date.now(),
  };
}
