"use server";

import { getServerAuth } from "@/auth";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import {
  BillingType,
  EnrollmentStatus,
  InvoiceType,
  PaymentStatus,
  UserRole,
} from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { emptyToUndefined, formDataToObject } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { generateMonthlyInvoices } from "@/lib/monthly-invoices";
import { createNotification } from "@/lib/notifications/notifications";
import {
  notifyStudentInvoiceGenerated,
  notifyStudentPaymentAdded,
} from "@/lib/notifications/school-notifications";
import {
  buildDueDateForPeriod,
  calculateEnrollmentDiscountAmount,
  getBillingPeriod,
  normalizeBillingDay,
} from "@/lib/billing";
import {
  containsInsensitive,
  parseDateRangeParams,
  parseNumberParam,
  parseTableFilterEnumParam,
  parseTextParam,
} from "@/lib/table-filters";
import {
  enrollmentActorRoleSchema,
  invoiceDeleteSchema,
  invoiceGenerateByStudentSchema,
  invoiceOneTimeDiscountSchema,
  paymentCreateSchema,
  refundCreateSchema,
} from "@/lib/validators";

export type BillingActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export type InvoiceTableFilters = {
  q?: string;
  status?: PaymentStatus;
  invoiceType?: InvoiceType;
  dueFrom?: Date;
  dueTo?: Date;
  finalMin?: number;
  finalMax?: number;
};

const BULK_PAID_ALL_METHOD = "Bulk Paid All";

function buildInvoiceWhere(
  schoolId: string,
  filters?: InvoiceTableFilters,
): Prisma.InvoiceWhereInput {
  const where: Prisma.InvoiceWhereInput = { schoolId };

  if (filters?.status) where.status = filters.status;
  if (filters?.invoiceType) where.invoiceType = filters.invoiceType;

  if (filters?.dueFrom || filters?.dueTo) {
    where.dueDate = {
      ...(filters.dueFrom ? { gte: filters.dueFrom } : {}),
      ...(filters.dueTo ? { lte: filters.dueTo } : {}),
    };
  }

  if (filters?.finalMin != null || filters?.finalMax != null) {
    where.finalAmount = {
      ...(filters.finalMin != null ? { gte: filters.finalMin } : {}),
      ...(filters.finalMax != null ? { lte: filters.finalMax } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { id: containsInsensitive(filters.q) },
      { student: { name: containsInsensitive(filters.q) } },
      {
        student: {
          enrollments: {
            some: { section: { name: containsInsensitive(filters.q) } },
          },
        },
      },
      {
        student: {
          enrollments: {
            some: {
              section: { class: { name: containsInsensitive(filters.q) } },
            },
          },
        },
      },
    ];
  }

  return where;
}

function resolveInvoiceStatus(
  finalAmount: Prisma.Decimal,
  paidAmount: Prisma.Decimal,
) {
  if (paidAmount.lessThanOrEqualTo(0)) return PaymentStatus.UNPAID;
  if (paidAmount.greaterThanOrEqualTo(finalAmount)) return PaymentStatus.PAID;
  return PaymentStatus.PARTIAL;
}

async function requireStaffOrAdmin() {
  const session = await getServerAuth();
  if (!session?.user?.id || !session.user.schoolId) {
    return { ok: false as const, message: "Unauthorized." };
  }

  const roleCheck = enrollmentActorRoleSchema.safeParse(session.user.role);
  if (!roleCheck.success) {
    return {
      ok: false as const,
      message: "Only staff/admin can manage payments.",
    };
  }

  return {
    ok: true as const,
    schoolId: session.user.schoolId,
    userId: session.user.id,
    role: session.user.role,
  };
}

async function requireAdminRefund() {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return actor;

  if (
    actor.role !== UserRole.SCHOOL_SUPER_ADMIN &&
    actor.role !== UserRole.SCHOOL_ADMIN &&
    actor.role !== UserRole.SUPER_ADMIN
  ) {
    return { ok: false as const, message: "Only admin can refund." };
  }

  return actor;
}

async function requireAdminInvoiceDelete() {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return actor;

  if (
    actor.role !== UserRole.SCHOOL_SUPER_ADMIN &&
    actor.role !== UserRole.SCHOOL_ADMIN &&
    actor.role !== UserRole.SUPER_ADMIN
  ) {
    return { ok: false as const, message: "Only admin can delete invoices." };
  }

  return actor;
}

export async function getInvoices() {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return [];

  return prisma.invoice.findMany({
    where: { schoolId: actor.schoolId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      invoiceType: true,
      billingYear: true,
      billingMonth: true,
      status: true,
      originalAmount: true,
      discount: true,
      oneTimeDiscount: true,
      finalAmount: true,
      paidAmount: true,
      dueDate: true,
      createdAt: true,
      tenant: { select: { currency: true } },
      student: {
        select: {
          id: true,
          name: true,
          enrollments: {
            where: { status: EnrollmentStatus.ACTIVE },
            select: {
              id: true,
              section: {
                select: {
                  id: true,
                  name: true,
                  class: { select: { name: true } },
                },
              },
            },
          },
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          amount: true,
          method: true,
          createdAt: true,
          refunds: {
            select: { id: true, amount: true, reason: true, createdAt: true },
          },
        },
      },
    },
  });
}

export async function getInvoiceGenerationStudents() {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return [];

  return prisma.student.findMany({
    where: {
      schoolId: actor.schoolId,
      enrollments: {
        some: {
          status: EnrollmentStatus.ACTIVE,
          billingType: BillingType.MONTHLY,
          monthlyBillingActive: true,
        },
      },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function getPaginatedInvoices({
  page,
  filters,
}: {
  page: number;
  filters?: InvoiceTableFilters;
}) {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) {
    return paginateQuery({
      page,
      count: async () => 0,
      query: async () => [],
    });
  }
  const where = buildInvoiceWhere(actor.schoolId, filters);

  return paginateQuery({
    page,
    count: () => prisma.invoice.count({ where }),
    query: ({ skip, take }) =>
      prisma.invoice.findMany({
        where,
        orderBy: { dueDate: "desc" },
        skip,
        take,
        select: {
          id: true,
          invoiceType: true,
          billingYear: true,
          billingMonth: true,
          status: true,
          originalAmount: true,
          discount: true,
          oneTimeDiscount: true,
          finalAmount: true,
          paidAmount: true,
          dueDate: true,
          createdAt: true,
          tenant: { select: { currency: true } },
          student: {
            select: {
              id: true,
              name: true,
              enrollments: {
                where: { status: EnrollmentStatus.ACTIVE },
                select: {
                  id: true,
                  section: {
                    select: {
                      id: true,
                      name: true,
                      class: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
          payments: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              amount: true,
              method: true,
              createdAt: true,
              refunds: {
                select: {
                  id: true,
                  amount: true,
                  reason: true,
                  createdAt: true,
                },
              },
            },
          },
        },
      }),
  });
}

export async function getInvoiceById(id: string) {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok || !id) return null;

  return prisma.invoice.findFirst({
    where: { id, schoolId: actor.schoolId },
    select: {
      id: true,
      invoiceType: true,
      billingYear: true,
      billingMonth: true,
      status: true,
      originalAmount: true,
      discount: true,
      oneTimeDiscount: true,
      finalAmount: true,
      paidAmount: true,
      dueDate: true,
      createdAt: true,
      tenant: { select: { currency: true } },
      student: {
        select: {
          id: true,
          name: true,
          enrollments: {
            where: { status: EnrollmentStatus.ACTIVE },
            select: {
              id: true,
              section: {
                select: {
                  id: true,
                  name: true,
                  capacity: true,
                  class: { select: { name: true, fee: true } },
                },
              },
            },
          },
        },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          amount: true,
          method: true,
          createdAt: true,
          refunds: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              amount: true,
              reason: true,
              createdAt: true,
            },
          },
        },
      },
    },
  });
}

export async function addPayment(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return { status: "error", message: actor.message };

  const raw = formDataToObject(formData);
  const parsed = paymentCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", message: parsed.error.errors[0]?.message };
  }

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: parsed.data.invoiceId, schoolId: actor.schoolId },
        select: {
          id: true,
          finalAmount: true,
          student: {
            select: {
              id: true,
              userId: true,
              name: true,
            },
          },
        },
      });

      if (!invoice) {
        throw new Error("Invoice not found.");
      }

      const paymentCount = await tx.payment.count({
        where: { schoolId: actor.schoolId, invoiceId: invoice.id },
      });
      if (paymentCount > 0) {
        throw new Error("Only one payment is allowed per invoice.");
      }

      const amount = new Prisma.Decimal(parsed.data.amount);
      const paymentAgg = await tx.payment.aggregate({
        where: { schoolId: actor.schoolId, invoiceId: invoice.id },
        _sum: { amount: true },
      });

      const refundAgg = await tx.refund.aggregate({
        where: {
          schoolId: actor.schoolId,
          payment: { invoiceId: invoice.id },
        },
        _sum: { amount: true },
      });

      const paidBefore = new Prisma.Decimal(paymentAgg._sum.amount ?? 0).sub(
        new Prisma.Decimal(refundAgg._sum.amount ?? 0),
      );
      const remaining = new Prisma.Decimal(invoice.finalAmount).sub(paidBefore);

      if (amount.greaterThan(remaining)) {
        throw new Error("Payment exceeds remaining balance.");
      }

      const payment = await tx.payment.create({
        data: {
          schoolId: actor.schoolId,
          invoiceId: invoice.id,
          amount,
          method: parsed.data.method,
        },
      });

      const paidAfter = paidBefore.add(amount);
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: paidAfter,
          status: resolveInvoiceStatus(
            new Prisma.Decimal(invoice.finalAmount),
            paidAfter,
          ),
        },
      });

      if (invoice.student.userId) {
        const formattedAmount = amount.toFixed(2);
        const sourceKey = `invoice-payment:${payment.id}`;
        await createNotification(tx, {
          userId: invoice.student.userId,
          type: "invoice.payment_added",
          title: "Invoice payment received",
          message: `A payment of ${formattedAmount} was added to your invoice by admin.`,
          sourceKey,
          metadata: {
            invoiceId: invoice.id,
            paymentId: payment.id,
            studentId: invoice.student.id,
            studentName: invoice.student.name,
            amount: formattedAmount,
            method: parsed.data.method,
          },
        });

        return {
          studentUserId: invoice.student.userId,
          studentId: invoice.student.id,
          studentName: invoice.student.name,
          invoiceId: invoice.id,
          paymentId: payment.id,
          formattedAmount,
          method: parsed.data.method,
        };
      }

      return null;
    });

    // Fire-and-forget: send push notification outside the transaction.
    if (txResult) {
      void notifyStudentPaymentAdded(prisma, {
        schoolId: actor.schoolId,
        actorId: actor.userId,
        studentUserId: txResult.studentUserId,
        studentId: txResult.studentId,
        studentName: txResult.studentName,
        invoiceId: txResult.invoiceId,
        paymentId: txResult.paymentId,
        amount: txResult.formattedAmount,
        method: txResult.method,
      });
    }
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Unable to add payment.",
    };
  }

  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/invoices");
  return { status: "success", message: "Payment added." };
}

export async function deleteInvoice(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireAdminInvoiceDelete();
  if (!actor.ok) {
    return { status: "error", message: actor.message, msgID: Date.now() };
  }

  const parsed = invoiceDeleteSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    const invoice = await prisma.invoice.findFirst({
      where: { id: parsed.data.id, schoolId: actor.schoolId },
      select: { id: true },
    });

    if (!invoice) {
      return {
        status: "error",
        message: "Invoice not found.",
        msgID: Date.now(),
      };
    }

    await prisma.invoice.delete({
      where: { id: invoice.id },
    });
  } catch (error) {
    console.error("deleteInvoice failed", error);
    return {
      status: "error",
      message: "Unable to delete invoice.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/invoices");
  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/analytics");

  return {
    status: "success",
    message: "Invoice deleted.",
    msgID: Date.now(),
  };
}

export async function updateInvoiceOneTimeDiscount(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return { status: "error", message: actor.message };

  const parsed = invoiceOneTimeDiscountSchema.safeParse(
    formDataToObject(formData),
  );
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: parsed.data.invoiceId, schoolId: actor.schoolId },
        select: {
          id: true,
          originalAmount: true,
          discount: true,
          oneTimeDiscount: true,
          paidAmount: true,
        },
      });

      if (!invoice) {
        throw new Error("Invoice not found.");
      }

      const originalAmount = new Prisma.Decimal(invoice.originalAmount);
      const paidAmount = new Prisma.Decimal(invoice.paidAmount);
      const currentDiscount = new Prisma.Decimal(invoice.discount);
      const currentOneTimeDiscount = new Prisma.Decimal(
        invoice.oneTimeDiscount,
      );
      const baseDiscount = currentDiscount.sub(currentOneTimeDiscount);
      const regularDiscount = baseDiscount.lessThan(0)
        ? new Prisma.Decimal(0)
        : baseDiscount;
      const oneTimeDiscount = new Prisma.Decimal(parsed.data.oneTimeDiscount);
      const totalDiscount = regularDiscount.add(oneTimeDiscount);

      if (totalDiscount.greaterThan(originalAmount)) {
        throw new Error("Discount cannot exceed the invoice original fee.");
      }

      const finalAmount = originalAmount.sub(totalDiscount);
      if (paidAmount.greaterThan(finalAmount)) {
        throw new Error(
          "Discount would make the final fee lower than the paid amount.",
        );
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          oneTimeDiscount,
          discount: totalDiscount,
          finalAmount,
          status: finalAmount.lessThanOrEqualTo(0)
            ? PaymentStatus.PAID
            : resolveInvoiceStatus(finalAmount, paidAmount),
        },
      });
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Unable to update invoice discount.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/invoices");
  revalidateLocalizedPath("/school/payments");
  return {
    status: "success",
    message: "Invoice discount updated.",
    msgID: Date.now(),
  };
}

export async function generateStudentMonthlyInvoice(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return { status: "error", message: actor.message };

  const raw = formDataToObject(formData);
  const parsed = invoiceGenerateByStudentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const student = await tx.student.findFirst({
        where: { id: parsed.data.studentId, schoolId: actor.schoolId },
        select: {
          id: true,
          schoolId: true,
          tenant: { select: { billingDayOfMonth: true } },
          enrollments: {
            where: {
              schoolId: actor.schoolId,
              status: EnrollmentStatus.ACTIVE,
              monthlyBillingActive: true,
              billingType: BillingType.MONTHLY,
            },
            select: {
              id: true,
              billingDayOfMonth: true,
              monthlyStartYear: true,
              monthlyStartMonth: true,
              enrolledAt: true,
              discountType: true,
              discountValue: true,
              focStartDate: true,
              focEndDate: true,
              section: {
                select: { capacity: true, class: { select: { fee: true } } },
              },
            },
          },
        },
      });
      if (!student) throw new Error("Student not found.");
      if (student.enrollments.length === 0) {
        throw new Error(
          "No active monthly enrollments found for this student.",
        );
      }

      const now = new Date();
      const period = getBillingPeriod(now);
      const periodEnrollments = student.enrollments.filter((enrollment) => {
        const startPeriod =
          enrollment.monthlyStartYear && enrollment.monthlyStartMonth
            ? {
                billingYear: enrollment.monthlyStartYear,
                billingMonth: enrollment.monthlyStartMonth,
              }
            : getBillingPeriod(enrollment.enrolledAt);

        if (startPeriod.billingYear !== period.billingYear) {
          return startPeriod.billingYear < period.billingYear;
        }

        return startPeriod.billingMonth <= period.billingMonth;
      });

      if (periodEnrollments.length === 0) {
        throw new Error(
          "No active monthly enrollments found for this billing month.",
        );
      }

      const existing = await tx.invoice.findFirst({
        where: {
          schoolId: actor.schoolId,
          studentId: student.id,
          invoiceType: InvoiceType.MONTHLY,
          billingYear: period.billingYear,
          billingMonth: period.billingMonth,
        },
        select: {
          id: true,
          oneTimeDiscount: true,
          paidAmount: true,
          _count: { select: { payments: true } },
        },
      });

      const amounts = periodEnrollments.reduce(
        (acc, enrollment) => {
          const capacity = Math.max(1, enrollment.section.capacity);
          const original = new Prisma.Decimal(enrollment.section.class.fee).div(
            capacity,
          );
          const discount = calculateEnrollmentDiscountAmount({
            originalAmount: original,
            discountType: enrollment.discountType,
            discountValue: new Prisma.Decimal(enrollment.discountValue),
            focStartDate: enrollment.focStartDate,
            focEndDate: enrollment.focEndDate,
            billingYear: period.billingYear,
            billingMonth: period.billingMonth,
          });
          return {
            originalAmount: acc.originalAmount.add(original),
            discount: acc.discount.add(discount),
          };
        },
        {
          originalAmount: new Prisma.Decimal(0),
          discount: new Prisma.Decimal(0),
        },
      );
      const oneTimeDiscount = existing
        ? new Prisma.Decimal(existing.oneTimeDiscount)
        : new Prisma.Decimal(0);
      const rawTotalDiscount = amounts.discount.add(oneTimeDiscount);
      const totalDiscount = rawTotalDiscount.greaterThan(
        amounts.originalAmount,
      )
        ? amounts.originalAmount
        : rawTotalDiscount;
      const finalAmount = amounts.originalAmount.sub(totalDiscount);
      const billingDayOfMonth = normalizeBillingDay(
        periodEnrollments[0].billingDayOfMonth ||
          student.tenant?.billingDayOfMonth,
      );
      const dueDate = buildDueDateForPeriod({
        billingYear: period.billingYear,
        billingMonth: period.billingMonth,
        billingDayOfMonth,
      });

      if (existing) {
        if (
          existing._count.payments > 0 ||
          new Prisma.Decimal(existing.paidAmount).greaterThan(0)
        ) {
          throw new Error("Monthly invoice already exists for this student.");
        }

        await tx.invoice.update({
          where: { id: existing.id },
          data: {
            originalAmount: amounts.originalAmount,
            discount: totalDiscount,
            finalAmount,
            paidAmount: new Prisma.Decimal(0),
            status: finalAmount.lessThanOrEqualTo(0)
              ? PaymentStatus.PAID
              : PaymentStatus.UNPAID,
            dueDate,
          },
        });

        return;
      }

      await tx.invoice.create({
        data: {
          schoolId: actor.schoolId,
          studentId: student.id,
          invoiceType: InvoiceType.MONTHLY,
          billingYear: period.billingYear,
          billingMonth: period.billingMonth,
          originalAmount: amounts.originalAmount,
          discount: totalDiscount,
          oneTimeDiscount,
          finalAmount,
          paidAmount: new Prisma.Decimal(0),
          status: finalAmount.lessThanOrEqualTo(0)
            ? PaymentStatus.PAID
            : PaymentStatus.UNPAID,
          dueDate,
        },
      });
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Unable to generate invoice.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/invoices");
  revalidateLocalizedPath("/school/payments");

  // Fire-and-forget: notify the student about the new invoice.
  prisma.invoice
    .findFirst({
      where: {
        schoolId: actor.schoolId,
        studentId: parsed.data.studentId,
        invoiceType: "MONTHLY",
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        finalAmount: true,
        student: { select: { userId: true } },
      },
    })
    .then((invoice) => {
      if (invoice?.student.userId) {
        void notifyStudentInvoiceGenerated(prisma, {
          schoolId: actor.schoolId,
          actorId: actor.userId,
          studentId: parsed.data.studentId,
          invoiceId: invoice.id,
          amount: invoice.finalAmount.toFixed(2),
        });
      }
    })
    .catch((err) => console.error("Invoice noti lookup failed", err));

  return {
    status: "success",
    message: "Invoice generated for student.",
    msgID: Date.now(),
  };
}

export async function bulkPayAllInvoices(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return { status: "error", message: actor.message };

  const raw = formDataToObject(formData);
  const q = parseTextParam(raw.q as string | undefined);
  const status = parseTableFilterEnumParam(
    raw.status as string | undefined,
    [PaymentStatus.UNPAID, PaymentStatus.PARTIAL, PaymentStatus.PAID] as const,
  );
  const invoiceType = parseTableFilterEnumParam(
    raw.invoiceType as string | undefined,
    [InvoiceType.ONE_TIME, InvoiceType.MONTHLY] as const,
  );
  const { from: dueFrom, to: dueTo } = parseDateRangeParams({
    from: raw.dueFrom as string | undefined,
    to: raw.dueTo as string | undefined,
  });
  const finalMin = parseNumberParam(raw.finalMin as string | undefined);
  const finalMax = parseNumberParam(raw.finalMax as string | undefined);

  const filterWhere = buildInvoiceWhere(actor.schoolId, {
    q,
    status,
    invoiceType,
    dueFrom,
    dueTo,
    finalMin,
    finalMax,
  });

  let paid = 0;
  let skipped = 0;

  const invoices = await prisma.invoice.findMany({
    where: {
      AND: [filterWhere, { status: { not: PaymentStatus.PAID } }],
    },
    select: { id: true },
  });

  for (const row of invoices) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const latest = await tx.invoice.findFirst({
          where: { id: row.id, schoolId: actor.schoolId },
          select: {
            id: true,
            finalAmount: true,
            paidAmount: true,
            status: true,
          },
        });

        if (!latest || latest.status === PaymentStatus.PAID) {
          return "skipped" as const;
        }

        const remaining = new Prisma.Decimal(latest.finalAmount).sub(
          new Prisma.Decimal(latest.paidAmount),
        );

        if (remaining.lessThanOrEqualTo(0)) {
          return "skipped" as const;
        }

        const updateResult = await tx.invoice.updateMany({
          where: {
            id: latest.id,
            schoolId: actor.schoolId,
            status: { not: PaymentStatus.PAID },
          },
          data: {
            paidAmount: latest.finalAmount,
            status: PaymentStatus.PAID,
          },
        });

        if (updateResult.count === 0) {
          return "skipped" as const;
        }

        await tx.payment.create({
          data: {
            schoolId: actor.schoolId,
            invoiceId: latest.id,
            amount: remaining,
            method: BULK_PAID_ALL_METHOD,
          },
        });

        return "paid" as const;
      });

      if (result === "paid") {
        paid += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      console.error("bulkPayAllInvoices item failed", {
        invoiceId: row.id,
        error,
      });
      skipped += 1;
    }
  }

  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/invoices");
  return {
    status: "success",
    message: `Paid ${paid} invoices. Skipped ${skipped}.`,
  };
}

export async function addRefund(
  _prevState: BillingActionState,
  formData: FormData,
): Promise<BillingActionState> {
  const actor = await requireAdminRefund();
  if (!actor.ok) return { status: "error", message: actor.message };

  const raw = formDataToObject(formData);
  const parsed = refundCreateSchema.safeParse({
    ...raw,
    reason: emptyToUndefined(raw.reason as string | undefined),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.errors[0]?.message };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: parsed.data.paymentId, schoolId: actor.schoolId },
        select: {
          id: true,
          amount: true,
          invoiceId: true,
          invoice: { select: { id: true, finalAmount: true } },
        },
      });

      if (!payment) {
        throw new Error("Payment not found.");
      }

      const refundAmount = new Prisma.Decimal(parsed.data.amount);
      const refundedAgg = await tx.refund.aggregate({
        where: { schoolId: actor.schoolId, paymentId: payment.id },
        _sum: { amount: true },
      });

      const refundedBefore = new Prisma.Decimal(refundedAgg._sum.amount ?? 0);
      const refundable = new Prisma.Decimal(payment.amount).sub(refundedBefore);
      if (refundAmount.greaterThan(refundable)) {
        throw new Error("Refund cannot exceed paid amount for this payment.");
      }

      await tx.refund.create({
        data: {
          schoolId: actor.schoolId,
          paymentId: payment.id,
          amount: refundAmount,
          reason: parsed.data.reason,
        },
      });

      const paymentAgg = await tx.payment.aggregate({
        where: { schoolId: actor.schoolId, invoiceId: payment.invoiceId },
        _sum: { amount: true },
      });
      const refundAgg = await tx.refund.aggregate({
        where: {
          schoolId: actor.schoolId,
          payment: { invoiceId: payment.invoiceId },
        },
        _sum: { amount: true },
      });

      const paidAfterRefund = new Prisma.Decimal(
        paymentAgg._sum.amount ?? 0,
      ).sub(new Prisma.Decimal(refundAgg._sum.amount ?? 0));

      await tx.invoice.update({
        where: { id: payment.invoice.id },
        data: {
          paidAmount: paidAfterRefund,
          status: resolveInvoiceStatus(
            new Prisma.Decimal(payment.invoice.finalAmount),
            paidAfterRefund,
          ),
        },
      });
    });
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Unable to process refund.",
    };
  }

  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/invoices");
  return { status: "success", message: "Refund created." };
}

export async function generateInvoicePDF(invoiceId: string) {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) {
    return { status: "error" as const, message: actor.message };
  }

  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, schoolId: actor.schoolId },
    select: { id: true },
  });

  if (!invoice) {
    return { status: "error" as const, message: "Invoice not found." };
  }

  return {
    status: "success" as const,
    url: `/school/invoices/${invoice.id}/pdf`,
  };
}

export async function generateMissingMonthlyInvoices(): Promise<BillingActionState> {
  const actor = await requireStaffOrAdmin();
  if (!actor.ok) return { status: "error", message: actor.message };

  try {
    const result = await generateMonthlyInvoices({
      now: new Date(),
      schoolId: actor.schoolId,
      actorId: actor.userId,
      currentPeriodOnly: false,
      respectCurrentPeriodDueDateGate: false,
    });

    revalidateLocalizedPath("/school/invoices");
    revalidateLocalizedPath("/school/payments");
    revalidateLocalizedPath("/school/enrollments");

    return {
      status: "success",
      message: `Created ${result.created} invoice${result.created === 1 ? "" : "s"} and skipped ${result.existing} existing invoice${result.existing === 1 ? "" : "s"}${result.gated > 0 ? ` (${result.gated} gated)` : ""}.`,
      msgID: Date.now(),
    };
  } catch (error) {
    console.error("generateMissingMonthlyInvoices failed", error);
    return {
      status: "error",
      message: "Unable to generate monthly invoices.",
      msgID: Date.now(),
    };
  }
}
