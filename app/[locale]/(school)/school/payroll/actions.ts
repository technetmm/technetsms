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
import { generatePayrollForCompletedSessions } from "@/lib/modules/payroll/services/payroll-generation.service";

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

  await generatePayrollForCompletedSessions({
    prisma,
    schoolId,
    month,
    actorId: (await requireSchoolAdminAccess()).id,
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
