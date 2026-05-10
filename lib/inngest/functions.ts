import { inngest } from "@/lib/inngest/client";
import { generateMonthlyInvoicesForCurrentPeriod } from "@/lib/jobs/monthly-invoice.job";
import { generatePayrollForMonth } from "@/lib/jobs/monthly-payroll.job";
import { dispatchTeacherReminders } from "@/lib/jobs/teacher-reminder.job";
import { cleanupExpiredReplacementClasses } from "@/lib/replacement-class";
import { cleanupExpiredCancellations } from "@/lib/class-cancel";
import { prisma } from "@/lib/prisma/client";

export const teacherReminderCron = inngest.createFunction(
  { id: "teacher-reminder-cron", triggers: [{ cron: "* * * * *" }] },
  async () => {
    return dispatchTeacherReminders();
  },
);

export const monthlyInvoiceCron = inngest.createFunction(
  { id: "monthly-invoice-cron", triggers: [{ cron: "0 * * * *" }] },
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

export const inngestFunctions = [
  teacherReminderCron,
  monthlyInvoiceCron,
  monthlyPayrollCron,
  cleanupTimetableCron,
];
