import {
  BillingType,
  DiscountType,
  EnrollmentStatus,
  InvoiceType,
  PaymentStatus,
} from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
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

type BillingPeriod = {
  billingYear: number;
  billingMonth: number;
};

type GenerateMonthlyInvoicesOptions = {
  now?: Date;
  schoolId?: string;
  actorId?: string;
  currentPeriodOnly?: boolean;
  respectCurrentPeriodDueDateGate?: boolean;
};

function comparePeriods(a: BillingPeriod, b: BillingPeriod) {
  if (a.billingYear !== b.billingYear) {
    return a.billingYear - b.billingYear;
  }
  return a.billingMonth - b.billingMonth;
}

function nextPeriod(period: BillingPeriod): BillingPeriod {
  if (period.billingMonth === 12) {
    return { billingYear: period.billingYear + 1, billingMonth: 1 };
  }
  return {
    billingYear: period.billingYear,
    billingMonth: period.billingMonth + 1,
  };
}

function getEnrollmentStartPeriod(enrollment: {
  monthlyStartYear: number | null;
  monthlyStartMonth: number | null;
  enrolledAt: Date;
}) {
  if (enrollment.monthlyStartYear && enrollment.monthlyStartMonth) {
    return {
      billingYear: enrollment.monthlyStartYear,
      billingMonth: enrollment.monthlyStartMonth,
    };
  }

  return getBillingPeriod(enrollment.enrolledAt);
}

export async function generateMonthlyInvoices(
  options: GenerateMonthlyInvoicesOptions = {},
) {
  const now = options.now ?? new Date();
  const currentPeriod = getBillingPeriod(now);

  const enrollments = await prisma.enrollment.findMany({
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
      invoices: {
        where: { invoiceType: InvoiceType.MONTHLY },
        select: {
          billingYear: true,
          billingMonth: true,
        },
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

  function trackSchool(
    schoolId: string,
    field: "created" | "existing" | "gated",
  ) {
    const summary = schoolSummaries.get(schoolId) ?? {
      created: 0,
      existing: 0,
      gated: 0,
    };
    summary[field] += 1;
    schoolSummaries.set(schoolId, summary);
  }

  for (const [studentId, studentEnrollments] of enrollmentsByStudent) {
    const primaryEnrollment = studentEnrollments[0];
    let startPeriod = currentPeriod;
    if (!options.currentPeriodOnly) {
      startPeriod = studentEnrollments.reduce<BillingPeriod>(
        (minPeriod, current) => {
          const candidate = getEnrollmentStartPeriod(current);
          return comparePeriods(candidate, minPeriod) < 0
            ? candidate
            : minPeriod;
        },
        getEnrollmentStartPeriod(studentEnrollments[0]),
      );
    }

    if (comparePeriods(startPeriod, currentPeriod) > 0) continue;

    const existingInvoices = await prisma.invoice.findMany({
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
        .filter((invoice) => invoice.billingYear && invoice.billingMonth)
        .map((invoice) => [
          `${invoice.billingYear}-${invoice.billingMonth}`,
          invoice,
        ]),
    );

    for (
      let period = startPeriod;
      comparePeriods(period, currentPeriod) <= 0;
      period = nextPeriod(period)
    ) {
      const periodEnrollments = studentEnrollments.filter(
        (enrollment) =>
          comparePeriods(getEnrollmentStartPeriod(enrollment), period) <= 0,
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
      const rawTotalDiscount = invoiceAmounts.discount.add(
        invoiceOneTimeDiscount,
      );
      const totalDiscount = rawTotalDiscount.greaterThan(
        invoiceAmounts.originalAmount,
      )
        ? invoiceAmounts.originalAmount
        : rawTotalDiscount;
      const finalAmount = invoiceAmounts.originalAmount.sub(totalDiscount);

      if (existingInvoice) {
        if (
          existingInvoice._count.payments === 0 &&
          new Prisma.Decimal(existingInvoice.paidAmount).lessThanOrEqualTo(0)
        ) {
          await prisma.invoice.update({
            where: { id: existingInvoice.id },
            data: {
              originalAmount: invoiceAmounts.originalAmount,
              discount: totalDiscount,
              finalAmount,
              paidAmount: new Prisma.Decimal(0),
              status: finalAmount.lessThanOrEqualTo(0)
                ? PaymentStatus.PAID
                : PaymentStatus.UNPAID,
              dueDate,
            },
          });
        }

        existing += 1;
        trackSchool(periodPrimaryEnrollment.schoolId, "existing");
        continue;
      }

      const invoice = await prisma.invoice.create({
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
          status: finalAmount.lessThanOrEqualTo(0)
            ? PaymentStatus.PAID
            : PaymentStatus.UNPAID,
          dueDate,
        },
      });

      // Fire-and-forget: notify the student.
      void notifyStudentInvoiceGenerated(prisma, {
        schoolId: periodPrimaryEnrollment.schoolId,
        actorId: options.actorId ?? "",
        studentId,
        invoiceId: invoice.id,
        amount: finalAmount.toFixed(2),
        notifyAdmins: false,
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
      notifyMonthlyInvoicesGenerated(prisma, {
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
