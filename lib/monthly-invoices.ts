import { prisma } from "@/lib/prisma";
import { BillingService } from "@/lib/modules/billing/services/billing.service";

type GenerateMonthlyInvoicesOptions = {
  now?: Date;
  schoolId?: string;
  actorId?: string;
  currentPeriodOnly?: boolean;
  respectCurrentPeriodDueDateGate?: boolean;
};

export async function generateMonthlyInvoices(
  options: GenerateMonthlyInvoicesOptions = {},
) {
  return BillingService.generateMonthlyInvoices(prisma, options);
}
