import { inngest } from "@/lib/inngest/client";
import { generateMonthlyInvoicesForCurrentPeriod } from "@/lib/jobs/monthly-invoice.job";
import { generatePayrollForMonth } from "@/lib/jobs/monthly-payroll.job";
import { dispatchTeacherReminders } from "@/lib/jobs/teacher-reminder.job";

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

export const inngestFunctions = [
  teacherReminderCron,
  monthlyInvoiceCron,
  monthlyPayrollCron,
];
