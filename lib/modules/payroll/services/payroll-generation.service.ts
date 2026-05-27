import {
  AttendanceStatus,
  ClassSessionStatus,
  PayrollRunStatus,
  SalaryRateType,
} from "@/app/generated/prisma/enums";
import { Prisma, type PrismaClient } from "@/app/generated/prisma/client";
import { logAction } from "@/lib/audit-log";
import { notifyPayrollGenerated } from "@/lib/notifications/school-notifications";
import { emitDomainEvent } from "@/lib/modules/events/domain-events";
import { createSessionFromScheduleForDate } from "@/lib/modules/sessions/services/class-session.service";
import {
  durationHours,
  endOfUtcMonthExclusive,
  startOfUtcDay,
  startOfUtcMonth,
} from "@/lib/modules/timezone/timezone.service";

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

function calculateAmount(input: {
  rateType: SalaryRateType;
  rate: Prisma.Decimal;
  totalHours: number;
  sessionCount: number;
  dayCount: number;
  weekCount: number;
}) {
  switch (input.rateType) {
    case SalaryRateType.PER_HOUR:
      return input.rate.mul(input.totalHours);
    case SalaryRateType.PER_SECTION:
      return input.rate.mul(input.sessionCount);
    case SalaryRateType.PER_DAY:
      return input.rate.mul(input.dayCount);
    case SalaryRateType.PER_WEEK:
      return input.rate.mul(input.weekCount);
    case SalaryRateType.PER_MONTH:
      return input.rate;
    case SalaryRateType.PER_YEAR:
      return input.rate.div(12);
    default:
      return input.rate;
  }
}

async function backfillLegacyCompletedSessionsForMonth(
  prisma: PrismaClient,
  input: { schoolId?: string; month: Date },
) {
  const monthEndExclusive = endOfUtcMonthExclusive(input.month);
  const records = await prisma.staffAttendance.findMany({
    where: {
      ...(input.schoolId ? { schoolId: input.schoolId } : {}),
      status: AttendanceStatus.PRESENT,
      date: { gte: input.month, lt: monthEndExclusive },
      classSessionId: null,
    },
    select: {
      id: true,
      schoolId: true,
      staffId: true,
      sectionId: true,
      date: true,
    },
  });

  for (const record of records) {
    const session = await createSessionFromScheduleForDate(prisma, {
      schoolId: record.schoolId,
      sectionId: record.sectionId,
      staffId: record.staffId,
      date: record.date,
    });
    if (!session) continue;

    const completed = await prisma.classSession.update({
      where: { id: session.id },
      data: {
        status:
          session.status === ClassSessionStatus.CANCELLED
            ? ClassSessionStatus.CANCELLED
            : ClassSessionStatus.COMPLETED,
        actualStaffId: record.staffId,
        completedAt:
          session.status === ClassSessionStatus.CANCELLED
            ? session.completedAt
            : session.completedAt ?? new Date(),
      },
    });

    await prisma.staffAttendance.update({
      where: { id: record.id },
      data: { classSessionId: completed.id },
    });
  }
}

export async function generatePayrollForCompletedSessions(input: {
  prisma: PrismaClient;
  month?: Date;
  schoolId?: string;
  actorId?: string | null;
}) {
  const prisma = input.prisma;
  const month = startOfUtcMonth(input.month ?? new Date());
  const monthEndExclusive = endOfUtcMonthExclusive(month);

  await backfillLegacyCompletedSessionsForMonth(prisma, {
    schoolId: input.schoolId,
    month,
  });

  const sessions = await prisma.classSession.findMany({
    where: {
      ...(input.schoolId ? { schoolId: input.schoolId } : {}),
      status: ClassSessionStatus.COMPLETED,
      startAt: { gte: month, lt: monthEndExclusive },
    },
    select: {
      id: true,
      schoolId: true,
      scheduledStaffId: true,
      actualStaffId: true,
      sessionDate: true,
      startAt: true,
      endAt: true,
      sectionId: true,
    },
    orderBy: [{ schoolId: "asc" }, { startAt: "asc" }],
  });

  const staffIds = [
    ...new Set(
      sessions.map((session) => session.actualStaffId ?? session.scheduledStaffId),
    ),
  ];

  const staffRows = await prisma.staff.findMany({
    where: {
      id: { in: staffIds },
      ...(input.schoolId ? { schoolId: input.schoolId } : {}),
    },
    select: {
      id: true,
      schoolId: true,
      salaryRateType: true,
      salaryRate: true,
      salaryCurrency: true,
    },
  });
  const staffById = new Map(staffRows.map((staff) => [staff.id, staff]));

  const schoolIds = [
    ...new Set([
      ...sessions.map((session) => session.schoolId),
      ...staffRows.map((staff) => staff.schoolId),
    ]),
  ];

  let generated = 0;
  const generatedBySchool = new Map<string, number>();

  await prisma.$transaction(async (tx) => {
    for (const schoolId of schoolIds) {
      const schoolSessions = sessions.filter(
        (session) => session.schoolId === schoolId,
      );
      const schoolStaffIds = [
        ...new Set(
          schoolSessions.map(
            (session) => session.actualStaffId ?? session.scheduledStaffId,
          ),
        ),
      ];

      const existingRun = await tx.payrollRun.findUnique({
        where: { schoolId_month: { schoolId, month } },
        select: { id: true, status: true },
      });
      if (
        existingRun &&
        (existingRun.status === PayrollRunStatus.APPROVED ||
          existingRun.status === PayrollRunStatus.PAID)
      ) {
        throw new Error("Approved or paid payroll runs cannot be recalculated.");
      }

      const run = await tx.payrollRun.upsert({
        where: { schoolId_month: { schoolId, month } },
        create: {
          schoolId,
          month,
          status: PayrollRunStatus.GENERATED,
          generatedByUserId: input.actorId ?? null,
        },
        update: {
          status: PayrollRunStatus.GENERATED,
          totalHours: new Prisma.Decimal(0),
          totalAmount: new Prisma.Decimal(0),
          generatedByUserId: input.actorId ?? null,
          generatedAt: new Date(),
        },
      });

      await tx.payrollSnapshot.deleteMany({
        where: { payrollRunId: run.id },
      });

      let runHours = 0;
      let runAmount = new Prisma.Decimal(0);
      const snapshotRows: Prisma.PayrollSnapshotCreateManyInput[] = [];

      for (const staffId of schoolStaffIds) {
        const staff = staffById.get(staffId);
        if (!staff) continue;

        const staffSessions = schoolSessions.filter(
          (session) =>
            (session.actualStaffId ?? session.scheduledStaffId) === staff.id,
        );
        const totalHours = staffSessions.reduce(
          (sum, session) => sum + durationHours(session.startAt, session.endAt),
          0,
        );
        const dayCount = new Set(
          staffSessions.map((session) =>
            startOfUtcDay(session.sessionDate).toISOString(),
          ),
        ).size;
        const weekCount = new Set(
          staffSessions.map((session) => getIsoWeekKey(session.sessionDate)),
        ).size;
        const rate = new Prisma.Decimal(staff.salaryRate ?? 0);
        const totalAmount = calculateAmount({
          rateType: staff.salaryRateType,
          rate,
          totalHours,
          sessionCount: staffSessions.length,
          dayCount,
          weekCount,
        });
        const hourlyAmount =
          staff.salaryRateType === SalaryRateType.PER_HOUR
            ? rate
            : staffSessions.length > 0
              ? totalAmount.div(staffSessions.length)
              : new Prisma.Decimal(0);

        if (
          staff.salaryRateType === SalaryRateType.PER_MONTH ||
          staff.salaryRateType === SalaryRateType.PER_YEAR
        ) {
          snapshotRows.push({
            schoolId,
            payrollRunId: run.id,
            staffId: staff.id,
            hours: new Prisma.Decimal(totalHours),
            rateType: staff.salaryRateType,
            rate,
            amount: totalAmount,
            currency: staff.salaryCurrency,
            metadata: {
              sessionCount: staffSessions.length,
              dayCount,
              weekCount,
            },
          });
        } else {
          for (const session of staffSessions) {
            const hours = durationHours(session.startAt, session.endAt);
            const amount =
              staff.salaryRateType === SalaryRateType.PER_HOUR
                ? rate.mul(hours)
                : hourlyAmount;
            snapshotRows.push({
              schoolId,
              payrollRunId: run.id,
              staffId: staff.id,
              classSessionId: session.id,
              hours: new Prisma.Decimal(hours),
              rateType: staff.salaryRateType,
              rate,
              amount,
              currency: staff.salaryCurrency,
              metadata: { sectionId: session.sectionId },
            });
          }
        }

        await tx.payroll.upsert({
          where: { staffId_month: { staffId: staff.id, month } },
          create: {
            schoolId,
            staffId: staff.id,
            month,
            totalHours: Math.round(totalHours),
            totalAmount,
          },
          update: {
            totalHours: Math.round(totalHours),
            totalAmount,
          },
        });

        runHours += totalHours;
        runAmount = runAmount.add(totalAmount);
        generated += 1;
        generatedBySchool.set(schoolId, (generatedBySchool.get(schoolId) ?? 0) + 1);
      }

      if (snapshotRows.length > 0) {
        await tx.payrollSnapshot.createMany({
          data: snapshotRows,
        });
      }

      await tx.payrollRun.update({
        where: { id: run.id },
        data: {
          totalHours: new Prisma.Decimal(runHours),
          totalAmount: runAmount,
        },
      });
    }
  }, { timeout: 30_000 });

  await Promise.all(
    Array.from(generatedBySchool.entries()).map(
      async ([schoolId, generatedCount]) => {
        await logAction({
          action: "GENERATE",
          entity: "PayrollRun",
          schoolId,
          userId: input.actorId,
          metadata: { month: month.toISOString(), generatedCount },
        });
        await emitDomainEvent("payroll.generated", {
          schoolId,
          actorId: input.actorId,
          entityId: `${schoolId}:${month.toISOString()}`,
          month: month.toISOString(),
          generatedCount,
        });
        await notifyPayrollGenerated(prisma, {
          schoolId,
          month,
          generatedCount,
        });
      },
    ),
  );

  return { generated, month };
}
