import { BillingType, DiscountType, InvoiceType } from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";

export const DEFAULT_BILLING_DAY = 5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function normalizeBillingDay(day?: number | null) {
  if (!day || Number.isNaN(day)) return DEFAULT_BILLING_DAY;
  return Math.min(28, Math.max(1, Math.trunc(day)));
}

export function getBillingPeriod(date = new Date()) {
  return {
    billingYear: date.getUTCFullYear(),
    billingMonth: date.getUTCMonth() + 1,
  };
}

export function getBillingPeriodRange({
  billingYear,
  billingMonth,
}: {
  billingYear: number;
  billingMonth: number;
}) {
  return {
    start: new Date(Date.UTC(billingYear, billingMonth - 1, 1, 0, 0, 0, 0)),
    end: new Date(Date.UTC(billingYear, billingMonth, 0, 23, 59, 59, 999)),
  };
}

function toUtcDay(value: Date) {
  return Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
  );
}

function getDaysInBillingPeriod({
  billingYear,
  billingMonth,
}: {
  billingYear: number;
  billingMonth: number;
}) {
  return new Date(Date.UTC(billingYear, billingMonth, 0)).getUTCDate();
}

export function buildDueDateForPeriod({
  billingYear,
  billingMonth,
  billingDayOfMonth,
  minDate,
}: {
  billingYear: number;
  billingMonth: number;
  billingDayOfMonth: number;
  minDate?: Date;
}) {
  const day = normalizeBillingDay(billingDayOfMonth);
  const date = new Date(Date.UTC(billingYear, billingMonth - 1, day, 0, 0, 0, 0));
  if (minDate && date < minDate) {
    return minDate;
  }
  return date;
}

export function calculateDiscountAmount({
  originalAmount,
  discountType,
  discountValue,
}: {
  originalAmount: Prisma.Decimal;
  discountType: DiscountType;
  discountValue: Prisma.Decimal;
}) {
  if (discountType === DiscountType.NONE || discountValue.lessThanOrEqualTo(0)) {
    return new Prisma.Decimal(0);
  }

  const rawDiscount =
    discountType === DiscountType.PERCENT
      ? originalAmount.mul(discountValue).div(100)
      : discountValue;

  if (rawDiscount.greaterThan(originalAmount)) {
    throw new Error("Discount cannot exceed the student fee.");
  }

  return rawDiscount;
}

export function isFocActiveForPeriod({
  focStartDate,
  focEndDate,
  billingYear,
  billingMonth,
}: {
  focStartDate?: Date | null;
  focEndDate?: Date | null;
  billingYear: number;
  billingMonth: number;
}) {
  return (
    getFocDaysInPeriod({
      focStartDate,
      focEndDate,
      billingYear,
      billingMonth,
    }) > 0
  );
}

export function getFocDaysInPeriod({
  focStartDate,
  focEndDate,
  billingYear,
  billingMonth,
}: {
  focStartDate?: Date | null;
  focEndDate?: Date | null;
  billingYear: number;
  billingMonth: number;
}) {
  if (!focStartDate) return 0;

  const periodStart = Date.UTC(billingYear, billingMonth - 1, 1);
  const periodEnd = Date.UTC(billingYear, billingMonth, 0);
  const focStart = toUtcDay(focStartDate);
  const focEnd = focEndDate ? toUtcDay(focEndDate) : periodEnd;
  const overlapStart = Math.max(periodStart, focStart);
  const overlapEnd = Math.min(periodEnd, focEnd);

  if (overlapStart > overlapEnd) return 0;
  return Math.floor((overlapEnd - overlapStart) / MS_PER_DAY) + 1;
}

export function calculateEnrollmentDiscountAmount({
  originalAmount,
  discountType,
  discountValue,
  focStartDate,
  focEndDate,
  billingYear,
  billingMonth,
}: {
  originalAmount: Prisma.Decimal;
  discountType: DiscountType;
  discountValue: Prisma.Decimal;
  focStartDate?: Date | null;
  focEndDate?: Date | null;
  billingYear: number;
  billingMonth: number;
}) {
  const focDays = getFocDaysInPeriod({
    focStartDate,
    focEndDate,
    billingYear,
    billingMonth,
  });

  if (focDays <= 0) {
    return calculateDiscountAmount({
      originalAmount,
      discountType,
      discountValue,
    });
  }

  const totalDays = getDaysInBillingPeriod({ billingYear, billingMonth });
  const focDiscount = originalAmount.mul(focDays).div(totalDays);
  const chargeableAmount = originalAmount.sub(focDiscount);

  if (chargeableAmount.lessThanOrEqualTo(0)) {
    return originalAmount;
  }

  const regularDiscount =
    discountType === DiscountType.NONE || discountValue.lessThanOrEqualTo(0)
      ? new Prisma.Decimal(0)
      : discountType === DiscountType.PERCENT
        ? chargeableAmount.mul(discountValue).div(100)
        : discountValue.mul(chargeableAmount).div(originalAmount);

  return focDiscount.add(regularDiscount);
}

export function resolveInvoiceType(billingType: BillingType): InvoiceType {
  return billingType === BillingType.MONTHLY ? InvoiceType.MONTHLY : InvoiceType.ONE_TIME;
}
