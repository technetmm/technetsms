import { Prisma, type PrismaClient } from "@/app/generated/prisma/client";
import { UserRole } from "@/app/generated/prisma/enums";
import { createNotification } from "@/lib/notifications/notifications";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";

/**
 * Centralised helpers that create a DB notification **and** send a web-push
 * notification for school-management events (section assignment, enrollment,
 * invoice, payment, progress).
 *
 * Every public function intentionally catches its own errors so callers can
 * fire-and-forget without wrapping in try/catch.
 *
 * RULES:
 * 1. The actor (current user) gets a DB notification (triggers toast) but NO push.
 * 2. Other school admins get both DB notification and push.
 */

// ─── helpers ──────────────────────────────────────────────────────────────

async function pushToUser(
  db: PrismaClient,
  userId: string,
  payload: {
    title: string;
    body: string;
    url: string;
    tag: string;
    type: string;
    metadata?: Prisma.JsonObject;
  },
  excludedUserId?: string,
) {
  if (userId === excludedUserId) return;

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId },
    select: { token: true },
  });
  if (subscriptions.length === 0) return;

  await deliverPushPayloadToSubscriptions(db, {
    subscriptions,
    payload,
  });
}

async function getSchoolAdmins(db: PrismaClient, schoolId: string) {
  return db.user.findMany({
    where: {
      schoolId,
      role: { in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN] },
    },
    select: { id: true },
  });
}

async function notifyAdmins(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    type: string;
    title: string;
    message: string;
    sourceKeyPrefix: string;
    url: string;
    metadata?: Prisma.JsonObject;
  },
) {
  const admins = await getSchoolAdmins(db, input.schoolId);
  const now = Date.now();

  for (const admin of admins) {
    await createNotification(db, {
      userId: admin.id,
      type: input.type,
      title: input.title,
      message: input.message,
      sourceKey: `${input.sourceKeyPrefix}:admin:${admin.id}:${now}`,
      metadata: input.metadata,
    });

    await pushToUser(
      db,
      admin.id,
      {
        title: input.title,
        body: input.message,
        url: input.url,
        tag: `${input.sourceKeyPrefix}:admin`,
        type: input.type.replace(/\./g, "-"),
        metadata: input.metadata,
      },
      input.actorId,
    );
  }
}

async function createAdminSummaryNotifications(
  db: PrismaClient,
  input: {
    schoolId: string;
    type: string;
    title: string;
    message: string;
    sourceKeyPrefix: string;
    metadata?: Prisma.JsonObject;
  },
) {
  const admins = await getSchoolAdmins(db, input.schoolId);

  for (const admin of admins) {
    await createNotification(db, {
      userId: admin.id,
      type: input.type,
      title: input.title,
      message: input.message,
      sourceKey: `${input.sourceKeyPrefix}:admin:${admin.id}`,
      metadata: input.metadata,
    });
  }
}

function formatYearMonth(year: number, month: number) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function formatMonthDateKey(month: Date) {
  return `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ─── Bulk generation summaries ───────────────────────────────────────────

export async function notifyMonthlyInvoicesGenerated(
  db: PrismaClient,
  input: {
    schoolId: string;
    billingYear: number;
    billingMonth: number;
    createdCount: number;
    skippedCount?: number;
    gatedCount?: number;
  },
) {
  if (input.createdCount <= 0) return;

  try {
    const period = formatYearMonth(input.billingYear, input.billingMonth);
    const skippedCount = input.skippedCount ?? 0;
    const gatedCount = input.gatedCount ?? 0;
    const extra =
      skippedCount > 0 || gatedCount > 0
        ? ` Skipped ${skippedCount}${gatedCount > 0 ? `, gated ${gatedCount}` : ""}.`
        : "";

    await createAdminSummaryNotifications(db, {
      schoolId: input.schoolId,
      type: "invoice.generated",
      title: "Monthly invoices generated",
      message: `${input.createdCount} monthly invoice${input.createdCount === 1 ? "" : "s"} generated for ${period}.${extra}`,
      sourceKeyPrefix: `monthly-invoices-generated:${input.schoolId}:${period}:${Date.now()}`,
      metadata: {
        billingYear: input.billingYear,
        billingMonth: input.billingMonth,
        createdCount: input.createdCount,
        skippedCount,
        gatedCount,
      },
    });
  } catch (error) {
    console.error("notifyMonthlyInvoicesGenerated failed", error);
  }
}

export async function notifyPayrollGenerated(
  db: PrismaClient,
  input: {
    schoolId: string;
    month: Date;
    generatedCount: number;
  },
) {
  if (input.generatedCount <= 0) return;

  try {
    const period = formatMonthDateKey(input.month);

    await createAdminSummaryNotifications(db, {
      schoolId: input.schoolId,
      type: "payroll.generated",
      title: "Payroll generated",
      message: `${input.generatedCount} payroll record${input.generatedCount === 1 ? "" : "s"} generated for ${period}.`,
      sourceKeyPrefix: `payroll-generated:${input.schoolId}:${period}:${Date.now()}`,
      metadata: {
        month: period,
        generatedCount: input.generatedCount,
      },
    });
  } catch (error) {
    console.error("notifyPayrollGenerated failed", error);
  }
}

// ─── Section → Teacher assigned ──────────────────────────────────────────

export async function notifyTeacherSectionAssigned(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    sectionId: string;
    sectionName: string;
    className: string;
    staffIds: string[];
  },
) {
  try {
    const staffRows = await db.staff.findMany({
      where: { id: { in: input.staffIds }, schoolId: input.schoolId },
      select: { id: true, userId: true, name: true },
    });

    const sectionLabel = `${input.sectionName} (${input.className})`;
    const title = "Assigned to section";
    const message = `Teacher assigned to ${sectionLabel}.`;

    // Notify teachers.
    for (const staff of staffRows) {
      await createNotification(db, {
        userId: staff.userId,
        type: "section.teacher_assigned",
        title: "Assigned to section",
        message: `You have been assigned to ${sectionLabel}.`,
        sourceKey: `section-assign:${input.sectionId}:${staff.id}:${Date.now()}`,
        metadata: {
          sectionId: input.sectionId,
          sectionName: input.sectionName,
          className: input.className,
          staffId: staff.id,
        },
      });

      await pushToUser(
        db,
        staff.userId,
        {
          title: "Assigned to section",
          body: `You have been assigned to ${sectionLabel}.`,
          url: "/teacher/sections",
          tag: `section-assign:${input.sectionId}:${staff.id}`,
          type: "section-teacher-assigned",
          metadata: { sectionId: input.sectionId },
        },
        input.actorId,
      );
    }

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "section.teacher_assigned",
      title,
      message,
      sourceKeyPrefix: `section-assign-admin:${input.sectionId}`,
      url: "/school/sections",
      metadata: { sectionId: input.sectionId },
    });
  } catch (error) {
    console.error("notifyTeacherSectionAssigned failed", error);
  }
}

// ─── Section → Teacher unassigned ────────────────────────────────────────

export async function notifyTeacherSectionUnassigned(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    sectionId: string;
    sectionName: string;
    className: string;
    staffId: string;
  },
) {
  try {
    const staff = await db.staff.findFirst({
      where: { id: input.staffId, schoolId: input.schoolId },
      select: { userId: true, name: true },
    });

    const sectionLabel = `${input.sectionName} (${input.className})`;
    const title = "Unassigned from section";
    const message = `Teacher unassigned from ${sectionLabel}.`;

    if (staff?.userId) {
      await createNotification(db, {
        userId: staff.userId,
        type: "section.teacher_unassigned",
        title: "Unassigned from section",
        message: `You have been unassigned from ${sectionLabel}.`,
        sourceKey: `section-unassign:${input.sectionId}:${input.staffId}:${Date.now()}`,
        metadata: {
          sectionId: input.sectionId,
          sectionName: input.sectionName,
          className: input.className,
          staffId: input.staffId,
        },
      });

      await pushToUser(
        db,
        staff.userId,
        {
          title: "Unassigned from section",
          body: `You have been unassigned from ${sectionLabel}.`,
          url: "/teacher/sections",
          tag: `section-unassign:${input.sectionId}:${input.staffId}`,
          type: "section-teacher-unassigned",
          metadata: { sectionId: input.sectionId },
        },
        input.actorId,
      );
    }

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "section.teacher_unassigned",
      title,
      message,
      sourceKeyPrefix: `section-unassign-admin:${input.sectionId}`,
      url: "/school/sections",
      metadata: { sectionId: input.sectionId },
    });
  } catch (error) {
    console.error("notifyTeacherSectionUnassigned failed", error);
  }
}

// ─── Enrollment → Student enrolled ───────────────────────────────────────

export async function notifyStudentEnrolled(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    studentId: string;
    sectionId: string;
  },
) {
  try {
    const [student, section] = await Promise.all([
      db.student.findFirst({
        where: { id: input.studentId, schoolId: input.schoolId },
        select: { userId: true, name: true },
      }),
      db.section.findFirst({
        where: { id: input.sectionId, schoolId: input.schoolId },
        select: { name: true, class: { select: { name: true } } },
      }),
    ]);

    if (!section) return;

    const sectionLabel = `${section.name} (${section.class.name})`;
    const title = "Student enrolled";
    const message = `${student?.name ?? "Student"} enrolled in ${sectionLabel}.`;

    if (student?.userId) {
      await createNotification(db, {
        userId: student.userId,
        type: "enrollment.student_enrolled",
        title: "Enrolled in section",
        message: `You have been enrolled in ${sectionLabel}.`,
        sourceKey: `enrollment:${input.sectionId}:${input.studentId}:${Date.now()}`,
        metadata: {
          sectionId: input.sectionId,
          sectionName: section.name,
          className: section.class.name,
          studentId: input.studentId,
        },
      });

      await pushToUser(
        db,
        student.userId,
        {
          title: "Enrolled in section",
          body: `You have been enrolled in ${sectionLabel}.`,
          url: "/student/dashboard",
          tag: `enrollment:${input.sectionId}:${input.studentId}`,
          type: "enrollment-student-enrolled",
          metadata: { sectionId: input.sectionId },
        },
        input.actorId,
      );
    }

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "enrollment.student_enrolled",
      title,
      message,
      sourceKeyPrefix: `enrollment-admin:${input.studentId}`,
      url: "/school/enrollments",
      metadata: { studentId: input.studentId, sectionId: input.sectionId },
    });
  } catch (error) {
    console.error("notifyStudentEnrolled failed", error);
  }
}

// ─── Enrollment → Status changed ─────────────────────────────────────────

export async function notifyStudentEnrollmentUpdated(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    enrollmentId: string;
    studentId: string;
    newStatus: string;
  },
) {
  try {
    const [student, enrollment] = await Promise.all([
      db.student.findFirst({
        where: { id: input.studentId, schoolId: input.schoolId },
        select: { userId: true, name: true },
      }),
      db.enrollment.findFirst({
        where: { id: input.enrollmentId, schoolId: input.schoolId },
        select: {
          section: {
            select: { name: true, class: { select: { name: true } } },
          },
        },
      }),
    ]);

    if (!enrollment) return;

    const sectionLabel = `${enrollment.section.name} (${enrollment.section.class.name})`;
    const title = "Enrollment status updated";
    const message = `${student?.name ?? "Student"}'s enrollment in ${sectionLabel} is now ${input.newStatus}.`;

    if (student?.userId) {
      await createNotification(db, {
        userId: student.userId,
        type: "enrollment.status_updated",
        title: "Enrollment updated",
        message: `Your enrollment in ${sectionLabel} has been updated to ${input.newStatus}.`,
        sourceKey: `enrollment-update:${input.enrollmentId}:${Date.now()}`,
        metadata: {
          enrollmentId: input.enrollmentId,
          sectionName: enrollment.section.name,
          className: enrollment.section.class.name,
          newStatus: input.newStatus,
        },
      });

      await pushToUser(
        db,
        student.userId,
        {
          title: "Enrollment updated",
          body: `Your enrollment in ${sectionLabel} has been updated to ${input.newStatus}.`,
          url: "/student/dashboard",
          tag: `enrollment-update:${input.enrollmentId}`,
          type: "enrollment-status-updated",
          metadata: { enrollmentId: input.enrollmentId },
        },
        input.actorId,
      );
    }

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "enrollment.status_updated",
      title,
      message,
      sourceKeyPrefix: `enrollment-update-admin:${input.enrollmentId}`,
      url: "/school/enrollments",
      metadata: {
        enrollmentId: input.enrollmentId,
        newStatus: input.newStatus,
      },
    });
  } catch (error) {
    console.error("notifyStudentEnrollmentUpdated failed", error);
  }
}

// ─── Enrollment → Progress updated ───────────────────────────────────────

export async function notifyStudentProgressUpdated(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    enrollmentId: string;
    progress: number;
    remark: string | null;
  },
) {
  try {
    const enrollment = await db.enrollment.findFirst({
      where: { id: input.enrollmentId, schoolId: input.schoolId },
      select: {
        student: { select: { userId: true, name: true } },
        section: {
          select: { name: true, class: { select: { name: true } } },
        },
      },
    });

    if (!enrollment) return;

    const sectionLabel = `${enrollment.section.name} (${enrollment.section.class.name})`;
    const title = "Student progress updated";
    const message = `${enrollment.student.name}'s progress in ${sectionLabel} updated to ${input.progress}%.`;

    if (enrollment.student.userId) {
      await createNotification(db, {
        userId: enrollment.student.userId,
        type: "enrollment.progress_updated",
        title: "Progress updated",
        message: `Your progress in ${sectionLabel} has been updated to ${input.progress}%.`,
        sourceKey: `enrollment-progress:${input.enrollmentId}:${Date.now()}`,
        metadata: {
          enrollmentId: input.enrollmentId,
          sectionName: enrollment.section.name,
          className: enrollment.section.class.name,
          progress: input.progress,
          remark: input.remark,
        },
      });

      await pushToUser(
        db,
        enrollment.student.userId,
        {
          title: "Progress updated",
          body: `Your progress in ${sectionLabel} has been updated to ${input.progress}%.`,
          url: "/student/dashboard",
          tag: `enrollment-progress:${input.enrollmentId}`,
          type: "enrollment-progress-updated",
          metadata: { enrollmentId: input.enrollmentId },
        },
        input.actorId,
      );
    }

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "enrollment.progress_updated",
      title,
      message,
      sourceKeyPrefix: `enrollment-progress-admin:${input.enrollmentId}`,
      url: "/school/sections",
      metadata: { enrollmentId: input.enrollmentId, progress: input.progress },
    });
  } catch (error) {
    console.error("notifyStudentProgressUpdated failed", error);
  }
}

// ─── Invoice → Generated ─────────────────────────────────────────────────

export async function notifyStudentInvoiceGenerated(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    studentId: string;
    invoiceId: string;
    amount: string;
    notifyAdmins?: boolean;
  },
) {
  try {
    const student = await db.student.findFirst({
      where: { id: input.studentId, schoolId: input.schoolId },
      select: { userId: true, name: true },
    });

    const title = "New invoice generated";
    const message = `A new invoice of ${input.amount} generated for ${student?.name ?? "Student"}.`;

    if (student?.userId) {
      await createNotification(db, {
        userId: student.userId,
        type: "invoice.generated",
        title: "New invoice",
        message: `A new invoice of ${input.amount} has been generated for you.`,
        sourceKey: `invoice-generated:${input.invoiceId}:${Date.now()}`,
        metadata: {
          invoiceId: input.invoiceId,
          studentId: input.studentId,
          amount: input.amount,
        },
      });

      await pushToUser(
        db,
        student.userId,
        {
          title: "New invoice",
          body: `A new invoice of ${input.amount} has been generated for you.`,
          url: "/student/invoices",
          tag: `invoice-generated:${input.invoiceId}`,
          type: "invoice-generated",
          metadata: { invoiceId: input.invoiceId },
        },
        input.actorId,
      );
    }

    if (input.notifyAdmins ?? true) {
      // Notify Admins.
      await notifyAdmins(db, {
        schoolId: input.schoolId,
        actorId: input.actorId,
        type: "invoice.generated",
        title,
        message,
        sourceKeyPrefix: `invoice-generated-admin:${input.invoiceId}`,
        url: "/school/invoices",
        metadata: { invoiceId: input.invoiceId, amount: input.amount },
      });
    }
  } catch (error) {
    console.error("notifyStudentInvoiceGenerated failed", error);
  }
}

// ─── Payment → Added ─────────────────────────────────────────────────────

export async function notifyStudentPaymentAdded(
  db: PrismaClient,
  input: {
    schoolId: string;
    actorId: string;
    studentUserId: string;
    studentId: string;
    studentName: string;
    invoiceId: string;
    paymentId: string;
    amount: string;
    method: string;
  },
) {
  try {
    const title = "Payment added";
    const message = `Payment of ${input.amount} added for ${input.studentName}.`;

    await pushToUser(
      db,
      input.studentUserId,
      {
        title: "Invoice payment received",
        body: `A payment of ${input.amount} was added to your invoice.`,
        url: "/student/invoices",
        tag: `invoice-payment:${input.paymentId}`,
        type: "invoice-payment-added",
        metadata: {
          invoiceId: input.invoiceId,
          paymentId: input.paymentId,
        },
      },
      input.actorId,
    );

    // Notify Admins.
    await notifyAdmins(db, {
      schoolId: input.schoolId,
      actorId: input.actorId,
      type: "invoice.payment_added",
      title,
      message,
      sourceKeyPrefix: `invoice-payment-admin:${input.paymentId}`,
      url: "/school/payments",
      metadata: { invoiceId: input.invoiceId, paymentId: input.paymentId },
    });
  } catch (error) {
    console.error("notifyStudentPaymentAdded failed", error);
  }
}
