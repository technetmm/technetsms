import { prisma } from "@/lib/prisma";
import { generatePayrollForCompletedSessions } from "@/lib/modules/payroll/services/payroll-generation.service";

function previousMonthStartUTC(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
}

export async function generatePayrollForMonth(options?: {
  month?: Date;
  schoolId?: string;
}) {
  return generatePayrollForCompletedSessions({
    prisma,
    month: options?.month ?? previousMonthStartUTC(new Date()),
    schoolId: options?.schoolId,
  });
}
