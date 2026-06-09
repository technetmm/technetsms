import { inngest } from "@/lib/inngest/client";
import { generateMonthlyInvoicesForCurrentPeriod } from "@/lib/jobs/monthly-invoice.job";
import { generatePayrollForMonth } from "@/lib/jobs/monthly-payroll.job";
import { dispatchTeacherReminders } from "@/lib/jobs/teacher-reminder.job";
import { cleanupExpiredReplacementClasses } from "@/lib/replacement-class";
import { cleanupExpiredCancellations } from "@/lib/class-cancel";
import { executeScheduledTransfers } from "@/lib/jobs/transfer.job";
import { prisma } from "@/lib/prisma";

export const teacherReminderCron = inngest.createFunction(
  { id: "teacher-reminder-cron", triggers: [{ cron: "* * * * *" }] },
  async () => {
    return dispatchTeacherReminders();
  },
);

export const monthlyInvoiceCron = inngest.createFunction(
  { id: "monthly-invoice-cron", triggers: [{ cron: "0 0 1 * *" }] },
  async () => {
    return generateMonthlyInvoicesForCurrentPeriod();
  },
);

export const monthlyPayrollCron = inngest.createFunction(
  { id: "monthly-payroll-cron", triggers: [{ cron: "10 0 1 * *" }] },
  async () => {
    return generatePayrollForMonth();
  },
);

export const cleanupTimetableCron = inngest.createFunction(
  { id: "cleanup-timetable-cron", triggers: [{ cron: "0 2 * * *" }] }, // Daily at 2 AM UTC
  async () => {
    const [replacementResult, cancellationResult] = await Promise.all([
      cleanupExpiredReplacementClasses(prisma),
      cleanupExpiredCancellations(prisma),
    ]);

    return {
      replacementClasses: replacementResult,
      cancellations: cancellationResult,
    };
  },
);

export const executeScheduledTransfersCron = inngest.createFunction(
  { id: "execute-scheduled-transfers-cron", triggers: [{ cron: "0 1 * * *" }] }, // Daily at 1 AM UTC
  async () => {
    return executeScheduledTransfers();
  },
);

export const lockCompletedSessionAttendance = inngest.createFunction(
  { id: "lock-completed-session-attendance", triggers: [{ event: "session.completed" }] },
  async ({ event, step }) => {
    await step.sleep("attendance-lock-grace-period", "24h");

    const sessionId = event.data.entityId as string | undefined;
    const schoolId = event.data.schoolId as string | undefined;
    if (!sessionId || !schoolId) return { locked: false };

    const result = await prisma.classSession.updateMany({
      where: {
        id: sessionId,
        schoolId,
        lockedAt: null,
        status: "COMPLETED",
      },
      data: { lockedAt: new Date() },
    });

    return { locked: result.count > 0 };
  },
);

export const aggregateAttendanceMarked = inngest.createFunction(
  { id: "aggregate-attendance-marked", triggers: [{ event: "attendance.marked" }] },
  async ({ event }) => {
    return {
      schoolId: event.data.schoolId,
      classSessionId: event.data.classSessionId,
      idempotencyKey: event.data.idempotencyKey,
    };
  },
);

export const aggregatePayrollGenerated = inngest.createFunction(
  { id: "aggregate-payroll-generated", triggers: [{ event: "payroll.generated" }] },
  async ({ event }) => {
    return {
      schoolId: event.data.schoolId,
      month: event.data.month,
      generatedCount: event.data.generatedCount,
      idempotencyKey: event.data.idempotencyKey,
    };
  },
);

export const inngestFunctions = [
  teacherReminderCron,
  monthlyInvoiceCron,
  monthlyPayrollCron,
  cleanupTimetableCron,
  lockCompletedSessionAttendance,
  aggregateAttendanceMarked,
  aggregatePayrollGenerated,
  executeScheduledTransfersCron,
];
