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
  calculateDiscountAmount,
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

    const billingDayOfMonth = normalizeBillingDay(
      primaryEnrollment.billingDayOfMonth ||
        primaryEnrollment.tenant?.billingDayOfMonth,
    );

    const invoiceAmounts = studentEnrollments.reduce(
      (acc, enrollment) => {
        const capacity = Math.max(1, enrollment.section.capacity);
        const enrollmentOriginal = new Prisma.Decimal(
          enrollment.section.class.fee,
        ).div(capacity);
        const enrollmentDiscount = calculateDiscountAmount({
          originalAmount: enrollmentOriginal,
          discountType: enrollment.discountType as DiscountType,
          discountValue: new Prisma.Decimal(enrollment.discountValue),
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
    const finalAmount = invoiceAmounts.originalAmount.sub(
      invoiceAmounts.discount,
    );

    const existingInvoices = await prisma.invoice.findMany({
      where: {
        schoolId: primaryEnrollment.schoolId,
        studentId,
        invoiceType: InvoiceType.MONTHLY,
      },
      select: { billingYear: true, billingMonth: true },
    });
    const existingPeriods = new Set(
      existingInvoices
        .filter((invoice) => invoice.billingYear && invoice.billingMonth)
        .map((invoice) => `${invoice.billingYear}-${invoice.billingMonth}`),
    );

    for (
      let period = startPeriod;
      comparePeriods(period, currentPeriod) <= 0;
      period = nextPeriod(period)
    ) {
      const periodKey = `${period.billingYear}-${period.billingMonth}`;
      if (existingPeriods.has(periodKey)) {
        existing += 1;
        trackSchool(primaryEnrollment.schoolId, "existing");
        continue;
      }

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
        trackSchool(primaryEnrollment.schoolId, "gated");
        continue;
      }

      const invoice = await prisma.invoice.create({
        data: {
          schoolId: primaryEnrollment.schoolId,
          studentId,
          invoiceType: InvoiceType.MONTHLY,
          billingYear: period.billingYear,
          billingMonth: period.billingMonth,
          originalAmount: invoiceAmounts.originalAmount,
          discount: invoiceAmounts.discount,
          finalAmount,
          paidAmount: new Prisma.Decimal(0),
          status: PaymentStatus.UNPAID,
          dueDate,
        },
      });

      // Fire-and-forget: notify the student.
      void notifyStudentInvoiceGenerated(prisma, {
        schoolId: primaryEnrollment.schoolId,
        actorId: options.actorId ?? "",
        studentId,
        invoiceId: invoice.id,
        amount: finalAmount.toFixed(2),
        notifyAdmins: false,
      });

      existingPeriods.add(periodKey);
      created += 1;
      trackSchool(primaryEnrollment.schoolId, "created");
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
