import {
  BillingType,
  DiscountType,
  EnrollmentStatus,
  InvoiceType,
  PaymentStatus,
} from "@/app/generated/prisma/enums";
import { Prisma, type PrismaClient } from "@/app/generated/prisma/client";
import { logAction } from "@/lib/audit-log";
import { emitDomainEvent } from "@/lib/modules/events/domain-events";
import {
  buildDueDateForPeriod,
  calculateEnrollmentDiscountAmount,
  getBillingPeriod,
  normalizeBillingDay,
} from "@/lib/billing";
import {
  notifyMonthlyInvoicesGenerated,
  notifyStudentInvoiceGenerated,
} from "@/lib/notifications/school-notifications";

type Db = PrismaClient | Prisma.TransactionClient;

export interface RecordPaymentInput {
  schoolId: string;
  invoiceId: string;
  amount: number;
  method: string;
  actorId: string;
}

export interface RecordRefundInput {
  schoolId: string;
  paymentId: string;
  amount: number;
  reason?: string;
  actorId: string;
}

export class BillingService {
  /**
   * Record a payment against an invoice and update the invoice state.
   * Enforces immutability: completely paid invoices cannot receive more payments.
   */
  static async recordPayment(db: Db, input: RecordPaymentInput) {
    if (input.amount <= 0) {
      throw new Error("Payment amount must be greater than zero.");
    }

    const invoice = await db.invoice.findFirst({
      where: { id: input.invoiceId, schoolId: input.schoolId },
      select: {
        id: true,
        finalAmount: true,
        paidAmount: true,
        status: true,
      },
    });

    if (!invoice) {
      throw new Error("Invoice not found.");
    }

    if (invoice.status === PaymentStatus.PAID) {
      throw new Error("Cannot pay an already fully paid invoice.");
    }

    const originalPaid = new Prisma.Decimal(invoice.paidAmount);
    const incomingAmt = new Prisma.Decimal(input.amount);
    const targetAmt = new Prisma.Decimal(invoice.finalAmount);
    const newPaid = originalPaid.add(incomingAmt);

    let status: PaymentStatus = PaymentStatus.PARTIAL;
    if (newPaid.greaterThanOrEqualTo(targetAmt)) {
      status = PaymentStatus.PAID;
    }

    const payment = await db.payment.create({
      data: {
        schoolId: input.schoolId,
        invoiceId: input.invoiceId,
        amount: incomingAmt,
        method: input.method,
      },
    });

    const updatedInvoice = await db.invoice.update({
      where: { id: input.invoiceId },
      data: {
        paidAmount: newPaid,
        status,
      },
    });

    await logAction({
      action: "RECORD_PAYMENT",
      entity: "Invoice",
      entityId: input.invoiceId,
      schoolId: input.schoolId,
      userId: input.actorId,
      metadata: { paymentId: payment.id, amount: input.amount, fromStatus: invoice.status, toStatus: status },
    });

    await emitDomainEvent("payment.completed", {
      schoolId: input.schoolId,
      actorId: input.actorId,
      entityId: payment.id,
      invoiceId: input.invoiceId,
      amount: input.amount,
    });

    return { payment, invoice: updatedInvoice };
  }

  /**
   * Record a refund against a payment.
   */
  static async recordRefund(db: Db, input: RecordRefundInput) {
    if (input.amount <= 0) {
      throw new Error("Refund amount must be greater than zero.");
    }

    const payment = await db.payment.findFirst({
      where: { id: input.paymentId, schoolId: input.schoolId },
      include: {
        invoice: true,
        refunds: true,
      },
    });

    if (!payment) {
      throw new Error("Payment record not found.");
    }

    const totalRefundedYet = payment.refunds.reduce(
      (sum, ref) => sum.add(new Prisma.Decimal(ref.amount)),
      new Prisma.Decimal(0),
    );
    const paymentAmt = new Prisma.Decimal(payment.amount);
    const incomingRefund = new Prisma.Decimal(input.amount);

    if (totalRefundedYet.add(incomingRefund).greaterThan(paymentAmt)) {
      throw new Error("Total refunded amount cannot exceed the original payment amount.");
    }

    const refund = await db.refund.create({
      data: {
        schoolId: input.schoolId,
        paymentId: input.paymentId,
        amount: incomingRefund,
        reason: input.reason ?? null,
      },
    });

    // Reduce the paid amount of the invoice
    const newPaidAmount = new Prisma.Decimal(payment.invoice.paidAmount).sub(incomingRefund);
    let status: PaymentStatus = PaymentStatus.PARTIAL;
    if (newPaidAmount.lessThanOrEqualTo(0)) {
      status = PaymentStatus.UNPAID;
    }

    const updatedInvoice = await db.invoice.update({
      where: { id: payment.invoice.id },
      data: {
        paidAmount: Math.max(0, newPaidAmount.toNumber()),
        status,
      },
    });

    await logAction({
      action: "RECORD_REFUND",
      entity: "Refund",
      entityId: refund.id,
      schoolId: input.schoolId,
      userId: input.actorId,
      metadata: { paymentId: input.paymentId, amount: input.amount, invoiceId: payment.invoice.id },
    });

    return { refund, invoice: updatedInvoice };
  }

  /**
   * Generates monthly invoices for active enrollments within a school and billing period.
   * Centralized from the legacy lib/monthly-invoices.ts implementation.
   */
  static async generateMonthlyInvoices(db: PrismaClient, options: {
    now?: Date;
    schoolId?: string;
    actorId?: string;
    currentPeriodOnly?: boolean;
    respectCurrentPeriodDueDateGate?: boolean;
  }) {
    const now = options.now ?? new Date();
    const currentPeriod = getBillingPeriod(now);

    const enrollments = await db.enrollment.findMany({
      where: {
        ...(options.schoolId ? { schoolId: options.schoolId } : {}),
        billingType: BillingType.MONTHLY,
        monthlyBillingActive: true,
        status: EnrollmentStatus.ACTIVE,
      },
      select: {
        id: true,
        schoolId: true,
        studentId: true,
        billingDayOfMonth: true,
        monthlyStartYear: true,
        monthlyStartMonth: true,
        enrolledAt: true,
        discountType: true,
        discountValue: true,
        focStartDate: true,
        focEndDate: true,
        section: {
          select: {
            capacity: true,
            class: { select: { fee: true } },
          },
        },
        tenant: {
          select: { billingDayOfMonth: true },
        },
      },
    });

    const enrollmentsByStudent = new Map<string, typeof enrollments>();
    for (const enrollment of enrollments) {
      const bucket = enrollmentsByStudent.get(enrollment.studentId) ?? [];
      bucket.push(enrollment);
      enrollmentsByStudent.set(enrollment.studentId, bucket);
    }

    let created = 0;
    let existing = 0;
    let gated = 0;
    const schoolSummaries = new Map<
      string,
      { created: number; existing: number; gated: number }
    >();

    const trackSchool = (schoolId: string, field: "created" | "existing" | "gated") => {
      const summary = schoolSummaries.get(schoolId) ?? { created: 0, existing: 0, gated: 0 };
      summary[field] += 1;
      schoolSummaries.set(schoolId, summary);
    };

    const comparePeriods = (a: { billingYear: number; billingMonth: number }, b: { billingYear: number; billingMonth: number }) => {
      if (a.billingYear !== b.billingYear) return a.billingYear - b.billingYear;
      return a.billingMonth - b.billingMonth;
    };

    const nextPeriod = (period: { billingYear: number; billingMonth: number }) => {
      if (period.billingMonth === 12) return { billingYear: period.billingYear + 1, billingMonth: 1 };
      return { billingYear: period.billingYear, billingMonth: period.billingMonth + 1 };
    };

    const getEnrollmentStartPeriod = (enrollment: typeof enrollments[0]) => {
      if (enrollment.monthlyStartYear && enrollment.monthlyStartMonth) {
        return { billingYear: enrollment.monthlyStartYear, billingMonth: enrollment.monthlyStartMonth };
      }
      return getBillingPeriod(enrollment.enrolledAt);
    };

    for (const [studentId, studentEnrollments] of enrollmentsByStudent) {
      const primaryEnrollment = studentEnrollments[0];
      let startPeriod = currentPeriod;

      if (!options.currentPeriodOnly) {
        startPeriod = studentEnrollments.reduce((minPeriod, current) => {
          const candidate = getEnrollmentStartPeriod(current);
          return comparePeriods(candidate, minPeriod) < 0 ? candidate : minPeriod;
        }, getEnrollmentStartPeriod(studentEnrollments[0]));
      }

      if (comparePeriods(startPeriod, currentPeriod) > 0) continue;

      const existingInvoices = await db.invoice.findMany({
        where: {
          schoolId: primaryEnrollment.schoolId,
          studentId,
          invoiceType: InvoiceType.MONTHLY,
        },
        select: {
          id: true,
          billingYear: true,
          billingMonth: true,
          oneTimeDiscount: true,
          paidAmount: true,
          _count: { select: { payments: true } },
        },
      });

      const existingPeriods = new Map(
        existingInvoices
          .filter((inv) => inv.billingYear && inv.billingMonth)
          .map((inv) => [`${inv.billingYear}-${inv.billingMonth}`, inv]),
      );

      for (
        let period = startPeriod;
        comparePeriods(period, currentPeriod) <= 0;
        period = nextPeriod(period)
      ) {
        const periodEnrollments = studentEnrollments.filter(
          (enrollment) => comparePeriods(getEnrollmentStartPeriod(enrollment), period) <= 0,
        );
        const periodPrimaryEnrollment = periodEnrollments[0];
        if (!periodPrimaryEnrollment) continue;

        const periodKey = `${period.billingYear}-${period.billingMonth}`;
        const existingInvoice = existingPeriods.get(periodKey);

        const billingDayOfMonth = normalizeBillingDay(
          periodPrimaryEnrollment.billingDayOfMonth ||
            periodPrimaryEnrollment.tenant?.billingDayOfMonth,
        );

        const dueDate = buildDueDateForPeriod({
          billingYear: period.billingYear,
          billingMonth: period.billingMonth,
          billingDayOfMonth,
        });

        const isCurrentPeriod = comparePeriods(period, currentPeriod) === 0;
        if (
          isCurrentPeriod &&
          options.respectCurrentPeriodDueDateGate &&
          now < dueDate
        ) {
          gated += 1;
          trackSchool(periodPrimaryEnrollment.schoolId, "gated");
          continue;
        }

        const invoiceAmounts = periodEnrollments.reduce(
          (acc, enrollment) => {
            const capacity = Math.max(1, enrollment.section.capacity);
            const enrollmentOriginal = new Prisma.Decimal(
              enrollment.section.class.fee,
            ).div(capacity);
            const enrollmentDiscount = calculateEnrollmentDiscountAmount({
              originalAmount: enrollmentOriginal,
              discountType: enrollment.discountType as DiscountType,
              discountValue: new Prisma.Decimal(enrollment.discountValue),
              focStartDate: enrollment.focStartDate,
              focEndDate: enrollment.focEndDate,
              billingYear: period.billingYear,
              billingMonth: period.billingMonth,
            });
            return {
              originalAmount: acc.originalAmount.add(enrollmentOriginal),
              discount: acc.discount.add(enrollmentDiscount),
            };
          },
          {
            originalAmount: new Prisma.Decimal(0),
            discount: new Prisma.Decimal(0),
          },
        );

        const invoiceOneTimeDiscount = existingInvoice
          ? new Prisma.Decimal(existingInvoice.oneTimeDiscount)
          : new Prisma.Decimal(0);
        const rawTotalDiscount = invoiceAmounts.discount.add(invoiceOneTimeDiscount);
        const totalDiscount = rawTotalDiscount.greaterThan(invoiceAmounts.originalAmount)
          ? invoiceAmounts.originalAmount
          : rawTotalDiscount;
        const finalAmount = invoiceAmounts.originalAmount.sub(totalDiscount);

        if (existingInvoice) {
          // If invoice exists but has no payments yet, update it
          if (
            existingInvoice._count.payments === 0 &&
            new Prisma.Decimal(existingInvoice.paidAmount).lessThanOrEqualTo(0)
          ) {
            await db.invoice.update({
              where: { id: existingInvoice.id },
              data: {
                originalAmount: invoiceAmounts.originalAmount,
                discount: totalDiscount,
                finalAmount,
                paidAmount: new Prisma.Decimal(0),
                status: finalAmount.lessThanOrEqualTo(0) ? PaymentStatus.PAID : PaymentStatus.UNPAID,
                dueDate,
              },
            });
          }

          existing += 1;
          trackSchool(periodPrimaryEnrollment.schoolId, "existing");
          continue;
        }

        const invoice = await db.invoice.create({
          data: {
            schoolId: periodPrimaryEnrollment.schoolId,
            studentId,
            invoiceType: InvoiceType.MONTHLY,
            billingYear: period.billingYear,
            billingMonth: period.billingMonth,
            originalAmount: invoiceAmounts.originalAmount,
            discount: totalDiscount,
            oneTimeDiscount: invoiceOneTimeDiscount,
            finalAmount,
            paidAmount: new Prisma.Decimal(0),
            status: finalAmount.lessThanOrEqualTo(0) ? PaymentStatus.PAID : PaymentStatus.UNPAID,
            dueDate,
          },
        });

        // Notify Student Invoice Generated
        void notifyStudentInvoiceGenerated(db, {
          schoolId: periodPrimaryEnrollment.schoolId,
          actorId: options.actorId ?? "",
          studentId,
          invoiceId: invoice.id,
          amount: finalAmount.toFixed(2),
          notifyAdmins: false,
        });

        // Emit invoice.created domain event
        await emitDomainEvent("invoice.created", {
          schoolId: periodPrimaryEnrollment.schoolId,
          actorId: options.actorId,
          entityId: invoice.id,
          finalAmount: finalAmount.toNumber(),
        });

        existingPeriods.set(periodKey, {
          id: invoice.id,
          billingYear: invoice.billingYear,
          billingMonth: invoice.billingMonth,
          oneTimeDiscount: invoice.oneTimeDiscount,
          paidAmount: invoice.paidAmount,
          _count: { payments: 0 },
        });
        created += 1;
        trackSchool(periodPrimaryEnrollment.schoolId, "created");
      }
    }

    await Promise.all(
      Array.from(schoolSummaries.entries()).map(([schoolId, summary]) =>
        notifyMonthlyInvoicesGenerated(db, {
          schoolId,
          billingYear: currentPeriod.billingYear,
          billingMonth: currentPeriod.billingMonth,
          createdCount: summary.created,
          skippedCount: summary.existing,
          gatedCount: summary.gated,
        }),
      ),
    );

    return {
      created,
      existing,
      gated,
      period: currentPeriod,
    };
  }
}
