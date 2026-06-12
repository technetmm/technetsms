"use server";

import { getServerAuth } from "@/auth";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import {
  AttendanceStatus,
  BillingType,
  Currency,
  DiscountType,
  EnrollmentStatus,
  InvoiceType,
  PaymentStatus,
  UserRole,
} from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { emptyToNull, formDataToObject } from "@/lib/form-utils";
import {
  enrollmentAttendanceSchema,
  enrollmentActorRoleSchema,
  enrollmentCreateSchema,
  enrollmentDetailsUpdateSchema,
  enrollmentProgressSchema,
  enrollmentUpdateSchema,
  attendanceUpdateSchema,
} from "@/lib/validators";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import {
  buildDueDateForPeriod,
  calculateEnrollmentDiscountAmount,
  getBillingPeriod,
  normalizeBillingDay,
} from "@/lib/billing";
import { paginateQuery } from "@/lib/pagination";
import { containsInsensitive } from "@/lib/table-filters";
import {
  getAttendanceClassStateForSectionOnDate,
  toUtcMidnight,
} from "@/lib/attendance-schedule";
import {
  notifyStudentEnrolled,
  notifyStudentEnrollmentUpdated,
  notifyStudentProgressUpdated,
} from "@/lib/notifications/school-notifications";
import {
  correctStudentAttendance,
  markStudentAttendanceFromLegacyInput,
} from "@/lib/modules/attendance/services/attendance.service";
import { logAction } from "@/lib/audit-log";

export type EnrollmentActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export type EnrollmentTableFilters = {
  q?: string;
  status?: EnrollmentStatus;
  enrolledFrom?: Date;
  enrolledTo?: Date;
};

const ENROLLMENT_ALLOWED_ROLES = new Set<UserRole>([
  UserRole.SCHOOL_SUPER_ADMIN,
  UserRole.SCHOOL_ADMIN,
  UserRole.SUPER_ADMIN,
]);

function getDefaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return date;
}

function resolveInvoiceStatus(
  finalAmount: Prisma.Decimal,
  paidAmount: Prisma.Decimal,
) {
  if (finalAmount.lessThanOrEqualTo(0)) return PaymentStatus.PAID;
  if (paidAmount.lessThanOrEqualTo(0)) return PaymentStatus.UNPAID;
  if (paidAmount.greaterThanOrEqualTo(finalAmount)) return PaymentStatus.PAID;
  return PaymentStatus.PARTIAL;
}

async function requireEnrollmentActor() {
  const session = await getServerAuth();
  if (!session?.user?.id || !session.user.schoolId) {
    return { ok: false as const, message: "Unauthorized." };
  }

  const roleParsed = enrollmentActorRoleSchema.safeParse(session.user.role);
  if (!roleParsed.success || !ENROLLMENT_ALLOWED_ROLES.has(session.user.role)) {
    return {
      ok: false as const,
      message: "Only staff/admin can enroll students.",
    };
  }

  return {
    ok: true as const,
    schoolId: session.user.schoolId,
    userId: session.user.id,
  };
}

export async function enrollStudent(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const actor = await requireEnrollmentActor();
  if (!actor.ok) {
    return { status: "error", message: actor.message, msgID: Date.now() };
  }

  const schoolId = actor.schoolId;
  const raw = formDataToObject(formData);
  const parsed = enrollmentCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const student = await prisma.student.findFirst({
    where: { id: parsed.data.studentId, schoolId },
    select: { id: true },
  });
  const tenant = await prisma.tenant.findFirst({
    where: { id: schoolId },
    select: { billingDayOfMonth: true },
  });

  if (!student) {
    return {
      status: "error",
      message: "Selected student is invalid.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const sectionRows = await tx.$queryRaw<
        Array<{ capacity: number; fee: string; billingType: BillingType }>
      >`
        SELECT s."capacity", c."fee", c."billingType"
        FROM "Section" s
        INNER JOIN "Class" c ON c."id" = s."classId"
        WHERE s."id" = ${parsed.data.sectionId}
          AND s."schoolId" = ${schoolId}
        FOR UPDATE
      `;

      const section = sectionRows[0];
      if (!section) {
        throw new Error("Selected section is invalid.");
      }

      const duplicate = await tx.enrollment.findFirst({
        where: {
          schoolId,
          studentId: parsed.data.studentId,
          sectionId: parsed.data.sectionId,
        },
        select: { id: true },
      });

      if (duplicate) {
        throw new Error(
          "This student is already enrolled in the selected section.",
        );
      }

      const enrolledCount = await tx.enrollment.count({
        where: {
          schoolId,
          sectionId: parsed.data.sectionId,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      if (enrolledCount >= section.capacity) {
        throw new Error("Section is full.");
      }

      const parsedDiscountType = parsed.data.discountType as DiscountType;
      const parsedDiscountValue = new Prisma.Decimal(parsed.data.discountValue);
      const billingType = section.billingType ?? BillingType.ONE_TIME;
      const billingDayOfMonth = normalizeBillingDay(tenant?.billingDayOfMonth);
      const enrollmentPeriod = getBillingPeriod(parsed.data.enrolledAt);

      await tx.enrollment.create({
        data: {
          schoolId,
          studentId: parsed.data.studentId,
          sectionId: parsed.data.sectionId,
          enrolledAt: parsed.data.enrolledAt,
          billingType,
          billingDayOfMonth,
          monthlyBillingActive: billingType === BillingType.MONTHLY,
          monthlyStartYear:
            billingType === BillingType.MONTHLY
              ? enrollmentPeriod.billingYear
              : null,
          monthlyStartMonth:
            billingType === BillingType.MONTHLY
              ? enrollmentPeriod.billingMonth
              : null,
          discountType: parsedDiscountType,
          discountValue: parsedDiscountValue,
          focStartDate: parsed.data.focStartDate,
          focEndDate: parsed.data.focEndDate,
          status: EnrollmentStatus.ACTIVE,
        },
      });
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unable to enroll student.";
    console.error("enrollStudent failed", error);
    return { status: "error", message, msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/students");
  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/sections");

  // Fire-and-forget: notify the enrolled student.
  void notifyStudentEnrolled(prisma, {
    schoolId,
    actorId: actor.userId,
    studentId: parsed.data.studentId,
    sectionId: parsed.data.sectionId,
  });

  return {
    status: "success",
    message: "Student enrolled successfully.",
    msgID: Date.now(),
  };
}

export async function getEnrollments(filters?: {
  sectionId?: string;
  studentId?: string;
  date?: Date;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.enrollment.findMany({
    where: {
      schoolId,
      ...(filters?.sectionId ? { sectionId: filters.sectionId } : {}),
      ...(filters?.studentId ? { studentId: filters.studentId } : {}),
      ...(filters?.date
        ? {
          attendance: {
            some: {
              date: filters.date,
            },
          },
        }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      status: true,
      enrolledAt: true,
      focStartDate: true,
      focEndDate: true,
      student: {
        select: {
          id: true,
          name: true,
        },
      },
      tenant: {
        select: {
          currency: true,
        },
      },
      section: {
        select: {
          id: true,
          name: true,
          class: {
            select: {
              name: true,
              fee: true,
              billingType: true,
            },
          },
        },
      },
      invoices: {
        select: {
          id: true,
          invoiceType: true,
          billingYear: true,
          billingMonth: true,
          originalAmount: true,
          discount: true,
          finalAmount: true,
          paidAmount: true,
          status: true,
          dueDate: true,
        },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      progress: {
        select: {
          id: true,
          progress: true,
          remark: true,
          updatedAt: true,
        },
      },
    },
  });
}

export async function getPaginatedEnrollments({
  page,
  filters,
}: {
  page: number;
  filters?: EnrollmentTableFilters;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Record<string, unknown> = { schoolId };

  if (filters?.status) {
    where.status = filters.status;
  }

  if (filters?.enrolledFrom || filters?.enrolledTo) {
    where.enrolledAt = {
      ...(filters.enrolledFrom ? { gte: filters.enrolledFrom } : {}),
      ...(filters.enrolledTo ? { lte: filters.enrolledTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { student: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.enrollment.count({ where }),
    query: ({ skip, take }) =>
      prisma.enrollment.findMany({
        where,
        orderBy: [{ enrolledAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          status: true,
          enrolledAt: true,
          focStartDate: true,
          focEndDate: true,
          student: {
            select: {
              id: true,
              name: true,
            },
          },
          tenant: {
            select: {
              currency: true,
            },
          },
          section: {
            select: {
              id: true,
              name: true,
              class: {
                select: {
                  name: true,
                  fee: true,
                  billingType: true,
                },
              },
            },
          },
          invoices: {
            select: {
              id: true,
              invoiceType: true,
              billingYear: true,
              billingMonth: true,
              originalAmount: true,
              discount: true,
              finalAmount: true,
              paidAmount: true,
              status: true,
              dueDate: true,
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          progress: {
            select: {
              id: true,
              progress: true,
              remark: true,
              updatedAt: true,
            },
          },
        },
      }),
  });
}

export async function getEnrollmentFormOptions() {
  const actor = await requireEnrollmentActor();
  if (!actor.ok) {
    return { students: [], sections: [], currency: Currency.USD };
  }

  const schoolId = actor.schoolId;
  const [students, sections, activeEnrollmentCounts, tenant] =
    await Promise.all([
      prisma.student.findMany({
        where: { schoolId, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.section.findMany({
        where: { schoolId },
        orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          capacity: true,
          class: { select: { name: true, fee: true, billingType: true } },
        },
      }),
      prisma.enrollment.groupBy({
        by: ["sectionId"],
        where: { schoolId, status: EnrollmentStatus.ACTIVE },
        _count: { _all: true },
      }),
      prisma.tenant.findFirst({
        where: { id: schoolId },
        select: { currency: true },
      }),
    ]);

  const enrolledMap = new Map(
    activeEnrollmentCounts.map((item) => [item.sectionId, item._count._all]),
  );

  return {
    currency: tenant?.currency ?? Currency.USD,
    students,
    sections: sections.map((section) => {
      const enrolledCount = enrolledMap.get(section.id) ?? 0;
      const isFull = enrolledCount >= section.capacity;
      return {
        id: section.id,
        name: `${section.class.name} • ${section.name}`,
        capacity: section.capacity,
        enrolledCount,
        isFull,
        perStudentFee: new Prisma.Decimal(section.class.fee)
          .div(section.capacity)
          .toString(),
        billingType: section.class.billingType,
      };
    }),
  };
}

export async function getEnrollmentEditFormOptions(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const [enrollment, students, sections, activeEnrollmentCounts, tenant] =
    await Promise.all([
      prisma.enrollment.findFirst({
        where: { id, schoolId },
        select: {
          id: true,
          sectionId: true,
          enrolledAt: true,
          status: true,
          discountType: true,
          discountValue: true,
          focStartDate: true,
          focEndDate: true,
          student: { select: { id: true, name: true } },
          section: {
            select: {
              id: true,
              name: true,
              class: { select: { name: true, billingType: true } },
            },
          },
        },
      }),
      prisma.student.findMany({
        where: { schoolId, status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.section.findMany({
        where: { schoolId },
        orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          capacity: true,
          class: { select: { name: true, fee: true, billingType: true } },
        },
      }),
      prisma.enrollment.groupBy({
        by: ["sectionId"],
        where: { schoolId, status: EnrollmentStatus.ACTIVE },
        _count: { _all: true },
      }),
      prisma.tenant.findFirst({
        where: { id: schoolId },
        select: { currency: true },
      }),
    ]);

  if (!enrollment) return null;

  const enrolledMap = new Map(
    activeEnrollmentCounts.map((item) => [item.sectionId, item._count._all]),
  );

  return {
    currency: tenant?.currency ?? Currency.USD,
    students,
    enrollment: {
      id: enrollment.id,
      sectionId: enrollment.sectionId,
      enrolledAt: enrollment.enrolledAt,
      status: enrollment.status,
      discountType: enrollment.discountType,
      discountValue: enrollment.discountValue.toString(),
      focStartDate: enrollment.focStartDate,
      focEndDate: enrollment.focEndDate,
      student: enrollment.student,
      sectionLabel: `${enrollment.section.class.name} • ${enrollment.section.name}`,
      billingType: enrollment.section.class.billingType,
    },
    sections: sections.map((section) => {
      const baseEnrolledCount = enrolledMap.get(section.id) ?? 0;
      const adjustedEnrolledCount =
        enrollment.status === EnrollmentStatus.ACTIVE &&
          enrollment.sectionId === section.id
          ? Math.max(0, baseEnrolledCount - 1)
          : baseEnrolledCount;
      const isFull = adjustedEnrolledCount >= section.capacity;

      return {
        id: section.id,
        name: `${section.class.name} • ${section.name}`,
        capacity: section.capacity,
        enrolledCount: adjustedEnrolledCount,
        isFull,
        perStudentFee: new Prisma.Decimal(section.class.fee)
          .div(section.capacity)
          .toString(),
        billingType: section.class.billingType,
      };
    }),
  };
}

export async function updateEnrollment(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const actor = await requireEnrollmentActor();
  if (!actor.ok) {
    return { status: "error", message: actor.message, msgID: Date.now() };
  }
  const schoolId = actor.schoolId;

  const raw = formDataToObject(formData);
  const parsed = enrollmentUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const existing = await prisma.enrollment.findFirst({
    where: { id: parsed.data.id, schoolId },
    select: { id: true },
  });

  if (!existing) {
    return {
      status: "error",
      message: "Enrollment not found.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.enrollment.update({
      where: { id: parsed.data.id },
      data: {
        status: parsed.data.status,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to update enrollment.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/sections");

  // Fire-and-forget: notify the student about status change.
  void notifyStudentEnrollmentUpdated(prisma, {
    schoolId,
    actorId: actor.userId,
    enrollmentId: parsed.data.id,
    studentId:
      (
        await prisma.enrollment.findFirst({
          where: { id: parsed.data.id, schoolId },
          select: { studentId: true },
        })
      )?.studentId ?? "",
    newStatus: parsed.data.status,
  });

  return {
    status: "success",
    message: "Enrollment updated.",
    msgID: Date.now(),
  };
}

export async function deleteEnrollment(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const id = String(formData.get("id") ?? "");
  if (!id) {
    return {
      status: "error",
      message: "Enrollment id is required.",
      msgID: Date.now(),
    };
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      _count: {
        select: {
          invoices: {
            where: {
              payments: { some: {} },
            },
          },
        },
      },
    },
  });

  if (!enrollment) {
    return {
      status: "error",
      message: "Enrollment not found.",
      msgID: Date.now(),
    };
  }

  if (enrollment._count.invoices > 0) {
    return {
      status: "error",
      message:
        "This enrollment has payment history. Remove payments first before deleting.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.enrollment.delete({
      where: { id: enrollment.id },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to delete enrollment.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/invoices");
  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/analytics");
  return {
    status: "success",
    message: "Enrollment deleted.",
    msgID: Date.now(),
  };
}

export async function updateEnrollmentDetails(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const actor = await requireEnrollmentActor();
  if (!actor.ok) {
    return { status: "error", message: actor.message, msgID: Date.now() };
  }
  const schoolId = actor.schoolId;

  const raw = formDataToObject(formData);
  const parsed = enrollmentDetailsUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const tenant = await prisma.tenant.findFirst({
    where: { id: schoolId },
    select: { billingDayOfMonth: true },
  });
  const billingDayOfMonth = normalizeBillingDay(tenant?.billingDayOfMonth);

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.enrollment.findFirst({
        where: { id: parsed.data.id, schoolId },
        select: {
          id: true,
          studentId: true,
          sectionId: true,
          status: true,
        },
      });

      if (!existing) {
        throw new Error("Enrollment not found.");
      }

      const student = await tx.student.findFirst({
        where: {
          id: parsed.data.studentId,
          schoolId,
          status: "ACTIVE",
        },
        select: { id: true },
      });

      if (!student) {
        throw new Error("Selected student is invalid.");
      }

      const sectionRows = await tx.$queryRaw<
        Array<{ capacity: number; fee: string; billingType: BillingType }>
      >`
        SELECT s."capacity", c."fee", c."billingType"
        FROM "Section" s
        INNER JOIN "Class" c ON c."id" = s."classId"
        WHERE s."id" = ${parsed.data.sectionId}
          AND s."schoolId" = ${schoolId}
        FOR UPDATE
      `;

      const targetSection = sectionRows[0];
      if (!targetSection) {
        throw new Error("Selected section is invalid.");
      }

      if (
        existing.studentId !== parsed.data.studentId ||
        existing.sectionId !== parsed.data.sectionId
      ) {
        const duplicate = await tx.enrollment.findFirst({
          where: {
            schoolId,
            studentId: parsed.data.studentId,
            sectionId: parsed.data.sectionId,
            id: { not: existing.id },
          },
          select: { id: true },
        });

        if (duplicate) {
          throw new Error(
            "This student is already enrolled in the selected section.",
          );
        }
      }

      if (parsed.data.status === EnrollmentStatus.ACTIVE) {
        const activeCount = await tx.enrollment.count({
          where: {
            schoolId,
            sectionId: parsed.data.sectionId,
            status: EnrollmentStatus.ACTIVE,
            id: { not: existing.id },
          },
        });

        if (activeCount >= targetSection.capacity) {
          throw new Error("Section is full.");
        }
      }

      const billingType = targetSection.billingType ?? BillingType.ONE_TIME;
      const enrollmentPeriod = getBillingPeriod(parsed.data.enrolledAt);
      const parsedDiscountType = parsed.data.discountType as DiscountType;
      const parsedDiscountValue = new Prisma.Decimal(parsed.data.discountValue);
      const focStartDate = parsed.data.focStartDate;
      const focEndDate = parsed.data.focStartDate
        ? parsed.data.focEndDate
        : null;
      const originalAmount = new Prisma.Decimal(targetSection.fee).div(
        targetSection.capacity,
      );
      const discount = calculateEnrollmentDiscountAmount({
        originalAmount,
        discountType: parsedDiscountType,
        discountValue: parsedDiscountValue,
        focStartDate,
        focEndDate,
        billingYear: enrollmentPeriod.billingYear,
        billingMonth: enrollmentPeriod.billingMonth,
      });
      const finalAmount = originalAmount.sub(discount);

      await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          studentId: parsed.data.studentId,
          sectionId: parsed.data.sectionId,
          enrolledAt: parsed.data.enrolledAt,
          status: parsed.data.status,
          discountType: parsedDiscountType,
          discountValue: parsedDiscountValue,
          focStartDate,
          focEndDate,
          billingType,
          billingDayOfMonth,
          monthlyBillingActive: billingType === BillingType.MONTHLY,
          monthlyStartYear:
            billingType === BillingType.MONTHLY
              ? enrollmentPeriod.billingYear
              : null,
          monthlyStartMonth:
            billingType === BillingType.MONTHLY
              ? enrollmentPeriod.billingMonth
              : null,
        },
      });

      const latestUnpaidInvoice = await tx.invoice.findFirst({
        where: {
          schoolId,
          enrollmentId: existing.id,
          status: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIAL] },
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          paidAmount: true,
        },
      });

      if (latestUnpaidInvoice) {
        const dueDate =
          billingType === BillingType.MONTHLY
            ? buildDueDateForPeriod({
              billingYear: enrollmentPeriod.billingYear,
              billingMonth: enrollmentPeriod.billingMonth,
              billingDayOfMonth,
            })
            : getDefaultDueDate();

        const dueDatePeriod = getBillingPeriod(dueDate);
        await tx.invoice.update({
          where: { id: latestUnpaidInvoice.id },
          data: {
            studentId: parsed.data.studentId,
            invoiceType:
              billingType === BillingType.MONTHLY
                ? InvoiceType.MONTHLY
                : InvoiceType.ONE_TIME,
            billingYear: dueDatePeriod.billingYear,
            billingMonth: dueDatePeriod.billingMonth,
            originalAmount,
            discount,
            finalAmount,
            dueDate,
            status: resolveInvoiceStatus(
              finalAmount,
              latestUnpaidInvoice.paidAmount,
            ),
          },
        });
      }
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unable to update enrollment.";
    return { status: "error", message, msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/students");
  revalidateLocalizedPath("/school/invoices");
  revalidateLocalizedPath("/school/payments");
  revalidateLocalizedPath("/school/analytics");

  // Fire-and-forget: notify the student about the enrollment update.
  void notifyStudentEnrollmentUpdated(prisma, {
    schoolId,
    actorId: actor.userId,
    enrollmentId: parsed.data.id,
    studentId: parsed.data.studentId,
    newStatus: parsed.data.status,
  });

  return {
    status: "success",
    message: "Enrollment details updated.",
    msgID: Date.now(),
  };
}

export async function markAttendance(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const session = await getServerAuth();
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = enrollmentAttendanceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  // Find enrollment based on studentId and sectionId
  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: parsed.data.studentId,
      sectionId: parsed.data.sectionId,
      // Allow TRANSFERRED enrollments so attendance can still be marked
      // for sessions that occurred before the effective transfer date.
      status: { in: ["ACTIVE", "TRANSFERRED"] },
      schoolId,
    },
    select: { id: true, status: true },
  });

  if (!enrollment) {
    return {
      status: "error",
      message:
        "No active enrollment found for the selected student and section.",
      msgID: Date.now(),
    };
  }

  // If the enrollment has been transferred, attendance can only be marked
  // for dates strictly before the effective transfer date.
  if (enrollment.status === "TRANSFERRED") {
    const transfer = await prisma.sectionTransfer.findFirst({
      where: {
        tenantId: schoolId,
        studentId: parsed.data.studentId,
        fromSectionId: parsed.data.sectionId,
        status: "COMPLETED",
      },
      select: { effectiveDate: true },
    });
    if (transfer) {
      const effectiveStart = new Date(transfer.effectiveDate);
      effectiveStart.setHours(0, 0, 0, 0);
      if (parsed.data.date >= effectiveStart) {
        return {
          status: "error",
          message:
            "Attendance in the old section can only be marked for dates before the transfer effective date.",
          msgID: Date.now(),
        };
      }
    }
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: parsed.data.sectionId,
    date: parsed.data.date,
  });

  if (!classState.canMarkAttendance) {
    return {
      status: "error",
      message:
        "Attendance cannot be marked for this date because the class is cancelled and no replacement class is scheduled.",
      msgID: Date.now(),
    };
  }

  if (
    classState.requiresLeaveStatus &&
    parsed.data.status !== AttendanceStatus.LEAVE
  ) {
    return {
      status: "error",
      message: "Cancelled classes can only be marked as leave.",
      msgID: Date.now(),
    };
  }

  const existingAttendance = await prisma.attendance.findFirst({
    where: {
      enrollmentId: enrollment.id,
      date: parsed.data.date,
    },
  });

  if (existingAttendance) {
    return {
      status: "error",
      message:
        "Attendance has already been marked for this student on this date.",
      msgID: Date.now(),
    };
  }

  try {
    await markStudentAttendanceFromLegacyInput(prisma, {
      schoolId,
      studentId: parsed.data.studentId,
      sectionId: parsed.data.sectionId,
      date: parsed.data.date,
      status: parsed.data.status,
      remark: parsed.data.remark,
      actorId: session?.user?.id,
    });
  } catch {
    return {
      status: "error",
      message: "Unable to save attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/analytics");
  return { status: "success", message: "Attendance saved.", msgID: Date.now() };
}

export async function getAttendanceRecords(filters?: {
  enrollmentId?: string;
  sectionId?: string;
  studentId?: string;
  date?: Date;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.attendance.findMany({
    where: {
      schoolId,
      ...(filters?.enrollmentId ? { enrollmentId: filters.enrollmentId } : {}),
      ...(filters?.date ? { date: filters.date } : {}),
      ...(filters?.sectionId || filters?.studentId
        ? {
          enrollment: {
            ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
            ...(filters.studentId ? { studentId: filters.studentId } : {}),
          },
        }
        : {}),
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
    select: {
      id: true,
      date: true,
      status: true,
      enrollmentId: true,
      enrollment: {
        select: {
          student: { select: { id: true, name: true } },
          section: {
            select: {
              id: true,
              name: true,
              class: { select: { name: true } },
            },
          },
        },
      },
      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },
    } as any,
  });
}

export async function deleteStudentAttendance(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const actor = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const attendanceId = formData.get("id") as string;
  if (!attendanceId) {
    return {
      status: "error",
      message: "Attendance ID is required.",
      msgID: Date.now(),
    };
  }

  // Verify the attendance record belongs to the school
  const existingAttendance = await prisma.attendance.findFirst({
    where: {
      id: attendanceId,
      schoolId,
    },
    select: {
      id: true,
      date: true,
      status: true,
      enrollmentId: true,
      classSessionId: true,
    },
  });

  if (!existingAttendance) {
    return {
      status: "error",
      message: "Attendance record not found.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.attendance.delete({
      where: { id: existingAttendance.id },
    });
    await logAction({
      action: "DELETE",
      entity: "Attendance",
      entityId: existingAttendance.id,
      schoolId,
      userId: actor.id,
      metadata: {
        enrollmentId: existingAttendance.enrollmentId,
        classSessionId: existingAttendance.classSessionId,
        date: existingAttendance.date.toISOString(),
        status: existingAttendance.status,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to delete attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/analytics");
  revalidateLocalizedPath("/school/reporting/attendance/students");
  return {
    status: "success",
    message: "Student attendance deleted.",
    msgID: Date.now(),
  };
}

export async function getStudentAttendanceEditData(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const attendance = await prisma.attendance.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      date: true,
      status: true,
      remark: true,
      enrollment: {
        select: {
          student: { select: { id: true, name: true } },
          section: {
            select: {
              id: true,
              name: true,
              class: { select: { name: true } },
            },
          },
        },
      },
      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!attendance) return null;

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: attendance.enrollment.section.id,
    date: attendance.date,
  });

  return {
    ...attendance,
    requiresLeaveStatus: classState.requiresLeaveStatus,
  };
}

export async function updateStudentAttendance(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const session = await getServerAuth();
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = attendanceUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const existing = await prisma.attendance.findFirst({
    where: { id: parsed.data.id, schoolId },
    select: {
      id: true,
      date: true,
      enrollment: {
        select: {
          sectionId: true,
        },
      },
    },
  });
  if (!existing) {
    return {
      status: "error",
      message: "Attendance record not found.",
      msgID: Date.now(),
    };
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: existing.enrollment.sectionId,
    date: existing.date,
  });

  if (
    classState.requiresLeaveStatus &&
    parsed.data.status !== AttendanceStatus.LEAVE
  ) {
    return {
      status: "error",
      message: "Cancelled classes can only be marked as leave.",
      msgID: Date.now(),
    };
  }

  try {
    await correctStudentAttendance(prisma, {
      schoolId,
      attendanceId: parsed.data.id,
      status: parsed.data.status,
      remark: parsed.data.remark,
      reason: parsed.data.remark,
      actorId: session?.user?.id,
    });
  } catch {
    return {
      status: "error",
      message: "Unable to update attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/attendance");
  revalidateLocalizedPath("/school/enrollments");
  revalidateLocalizedPath("/school/analytics");
  return {
    status: "success",
    message: "Attendance updated.",
    msgID: Date.now(),
  };
}

export async function getPaginatedAttendanceRecords({
  page,
  filters,
}: {
  page: number;
  filters?: {
    enrollmentId?: string;
    sectionId?: string;
    studentId?: string;
    status?: "PRESENT" | "ABSENT" | "LATE" | "LEAVE" | "ALL";
    q?: string;
    dateFrom?: Date;
    dateTo?: Date;
    date?: Date;
  };
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  Object.entries(filters || {}).forEach(([key, value]) => {
    if (value === "ALL") {
      delete filters?.[key as keyof typeof filters];
    }
  });

  const where: Record<string, unknown> = {
    schoolId,
    ...(filters?.enrollmentId ? { enrollmentId: filters.enrollmentId } : {}),
    ...(filters?.status ? { status: filters.status } : {}),
    ...(filters?.date ? { date: filters.date } : {}),
    ...(filters?.dateFrom || filters?.dateTo
      ? {
        date: {
          ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
          ...(filters.dateTo ? { lte: filters.dateTo } : {}),
        },
      }
      : {}),
    ...(filters?.sectionId || filters?.studentId
      ? {
        enrollment: {
          ...(filters.sectionId ? { sectionId: filters.sectionId } : {}),
          ...(filters.studentId ? { studentId: filters.studentId } : {}),
        },
      }
      : {}),
  };

  if (filters?.q) {
    where.OR = [
      { enrollment: { student: { name: containsInsensitive(filters.q) } } },
      { enrollment: { section: { name: containsInsensitive(filters.q) } } },
      {
        enrollment: {
          section: { class: { name: containsInsensitive(filters.q) } },
        },
      },
      {
        createdBy: {
          name: containsInsensitive(filters.q),
        },
      },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.attendance.count({ where }),
    query: ({ skip, take }) =>
      prisma.attendance.findMany({
        where,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          date: true,
          status: true,
          enrollmentId: true,
          enrollment: {
            select: {
              student: { select: { id: true, name: true } },
              section: {
                select: {
                  id: true,
                  name: true,
                  class: { select: { name: true } },
                },
              },
            },
          },
          remark: true,
          createdBy: {
            select: {
              id: true,
              name: true,
            },
          },
        } as any,
      }),
  });
}

export async function updateProgress(
  _prevState: EnrollmentActionState,
  formData: FormData,
): Promise<EnrollmentActionState> {
  const actor = await requireEnrollmentActor();
  if (!actor.ok) {
    return { status: "error", message: actor.message, msgID: Date.now() };
  }
  const schoolId = actor.schoolId;

  const raw = formDataToObject(formData);
  const parsed = enrollmentProgressSchema.safeParse({
    ...raw,
    remark: emptyToNull(raw.remark as string | undefined),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: { id: parsed.data.enrollmentId, schoolId },
    select: { id: true },
  });

  if (!enrollment) {
    return {
      status: "error",
      message: "Selected enrollment is invalid.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.progress.upsert({
      where: { enrollmentId: parsed.data.enrollmentId },
      create: {
        schoolId,
        enrollmentId: parsed.data.enrollmentId,
        progress: parsed.data.progress,
        remark: parsed.data.remark,
      },
      update: {
        progress: parsed.data.progress,
        remark: parsed.data.remark,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to save progress.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/enrollments");

  // Fire-and-forget: notify the student about progress update.
  void notifyStudentProgressUpdated(prisma, {
    schoolId,
    actorId: actor.userId,
    enrollmentId: parsed.data.enrollmentId,
    progress: parsed.data.progress,
    remark: parsed.data.remark ?? "-",
  });

  return { status: "success", message: "Progress updated.", msgID: Date.now() };
}

export async function getSectionsByStudentId(studentId: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const sections = await prisma.section.findMany({
    where: {
      schoolId,
      enrollments: {
        some: {
          studentId,
          status: { in: ["ACTIVE", "TRANSFERRED"] },
        },
      },
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  // Get unique sections
  return sections.filter(
    (section, index, self) =>
      self.findIndex((s) => s.id === section.id) === index,
  );
}

export async function getSectionsByStudentAndDate(
  studentId: string,
  dateInput: string,
) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!studentId || !dateInput) return [];
  const targetDate = toUtcMidnight(new Date(`${dateInput}T00:00:00.000Z`));
  if (Number.isNaN(targetDate.getTime())) return [];

  const [sections, completedTransfers] = await Promise.all([
    prisma.section.findMany({
      where: {
        schoolId,
        enrollments: {
          some: {
            studentId,
            status: { in: ["ACTIVE", "TRANSFERRED"] },
          },
        },
      },
      select: {
        id: true,
        name: true,
      },
      orderBy: { name: "asc" },
    }),
    // Fetch completed transfers to exclude old sections on/after effective date
    prisma.sectionTransfer.findMany({
      where: { tenantId: schoolId, studentId, status: "COMPLETED" },
      select: { fromSectionId: true, effectiveDate: true },
    }),
  ]);

  // Build a map of sectionId -> effectiveDate for transferred-out sections
  const transferEffectiveDates = new Map(
    completedTransfers.map((t) => [t.fromSectionId, t.effectiveDate]),
  );

  // Exclude old sections where the target date is on or after the effective date
  const eligibleSections = sections.filter((section) => {
    const effectiveDate = transferEffectiveDates.get(section.id);
    if (effectiveDate) {
      const effectiveStart = new Date(effectiveDate);
      effectiveStart.setHours(0, 0, 0, 0);
      return targetDate < effectiveStart;
    }
    return true;
  });

  const eligible = await Promise.all(
    eligibleSections.map(async (section) => {
      const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
        schoolId,
        sectionId: section.id,
        date: targetDate,
      });
      return classState.canMarkAttendance
        ? { ...section, requiresLeaveStatus: classState.requiresLeaveStatus }
        : null;
    }),
  );

  return eligible.filter(
    (
      section,
    ): section is { id: string; name: string; requiresLeaveStatus: boolean } =>
      Boolean(section),
  );
}

export async function getEnrolledStudents() {
  const schoolId = await requireTenant();

  const studnets = await prisma.student.findMany({
    where: {
      schoolId,
      status: "ACTIVE",
      enrollments: {
        some: {
          status: { in: ["ACTIVE", "TRANSFERRED"] },
        },
      },
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: 'asc' }
  });

  return studnets;
}

export async function getEnrolledSections() {
  const schoolId = await requireTenant();

  const sections = await prisma.section.findMany({
    where: {
      schoolId,
      enrollments: {
        some: {
          status: { in: ["ACTIVE", "TRANSFERRED"] },
        },
      },
    },
    orderBy: {
      name: "asc",
    },
    select: {
      id: true,
      name: true,
      class: {
        select: {
          name: true,
        },
      },
    },
  });

  return sections.filter(
    (section, index, self) =>
      self.findIndex((s) => s.id === section.id) === index,
  );
}
