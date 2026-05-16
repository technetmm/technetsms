"use server";

import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import { logAction } from "@/lib/audit-log";
import { Currency } from "@/app/generated/prisma/enums";
import { formatMoney } from "@/lib/formatter";
import { getLocale } from "next-intl/server";

export type ExportState = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64?: string;
};

const EXCEL_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PDF_MIME_TYPE = "application/pdf";

function stamp(prefix: string) {
  return `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

function buildDownloadResult({
  fileName,
  mimeType,
  buffer,
}: {
  fileName: string;
  mimeType: string;
  buffer: Buffer | ArrayBuffer;
}): ExportState {
  const content =
    buffer instanceof ArrayBuffer ? Buffer.from(new Uint8Array(buffer)) : buffer;

  return {
    status: "success",
    fileName,
    mimeType,
    base64: content.toString("base64"),
  };
}

export async function exportStudentsToExcel(): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const students = await prisma.student.findMany({
    where: { schoolId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      userId: true,
      schoolId: true,
      branchId: true,
      name: true,
      otherName: true,
      gender: true,
      dob: true,
      admissionDate: true,
      fatherName: true,
      motherName: true,
      phone: true,
      address: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      branch: {
        select: {
          name: true,
        },
      },
      user: {
        select: {
          email: true,
        },
      },
    },
  });

  const buffer = await buildExcelBuffer({
    sheetName: "Students",
    headers: [
      "Student ID",
      "User ID",
      "School ID",
      "Branch ID",
      "Branch",
      "Name",
      "Other Name",
      "Gender",
      "Date of Birth",
      "Admission Date",
      "Father Name",
      "Mother Name",
      "Phone",
      "Address",
      "Status",
      "Account Email",
      "Created At",
      "Updated At",
    ],
    rows: students.map((s) => [
      s.id,
      s.userId ?? "-",
      s.schoolId,
      s.branchId ?? "-",
      s.branch?.name ?? "-",
      s.name,
      s.otherName ?? "-",
      s.gender,
      s.dob,
      s.admissionDate,
      s.fatherName ?? "-",
      s.motherName ?? "-",
      s.phone ?? "-",
      s.address ?? "-",
      s.status,
      s.user?.email ?? "-",
      s.createdAt,
      s.updatedAt,
    ]),
  });

  const fileName = `${stamp("students")}.xlsx`;

  await logAction({
    action: "EXPORT",
    entity: "Student",
    schoolId,
    metadata: { format: "xlsx", count: students.length },
  });

  return buildDownloadResult({
    fileName,
    mimeType: EXCEL_MIME_TYPE,
    buffer,
  });
}

export async function exportStaffToExcel(): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const staff = await prisma.staff.findMany({
    where: { schoolId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      userId: true,
      schoolId: true,
      branchId: true,
      name: true,
      jobTitle: true,
      nrcNumber: true,
      dob: true,
      email: true,
      gender: true,
      maritalStatus: true,
      parmentAddress: true,
      currentAddress: true,
      phone: true,
      hireDate: true,
      exitDate: true,
      status: true,
      yearOfService: true,
      remark: true,
      salaryRateType: true,
      salaryCurrency: true,
      salaryRate: true,
      createdAt: true,
      updatedAt: true,
      branch: {
        select: {
          name: true,
        },
      },
      user: {
        select: {
          email: true,
          role: true,
        },
      },
    },
  });

  const buffer = await buildExcelBuffer({
    sheetName: "Staff",
    headers: [
      "Staff ID",
      "User ID",
      "School ID",
      "Branch ID",
      "Branch",
      "Name",
      "Job Title",
      "NRC Number",
      "Date of Birth",
      "Email",
      "Account Email",
      "Account Role",
      "Gender",
      "Marital Status",
      "Permanent Address",
      "Current Address",
      "Phone",
      "Hire Date",
      "Exit Date",
      "Status",
      "Year of Service",
      "Salary Rate Type",
      "Salary Currency",
      "Salary Rate",
      "Remark",
      "Created At",
      "Updated At",
    ],
    rows: staff.map((t) => [
      t.id,
      t.userId,
      t.schoolId,
      t.branchId ?? "-",
      t.branch?.name ?? "-",
      t.name,
      t.jobTitle,
      t.nrcNumber,
      t.dob,
      t.email,
      t.user.email,
      t.user.role,
      t.gender,
      t.maritalStatus,
      t.parmentAddress ?? "-",
      t.currentAddress ?? "-",
      t.phone ?? "-",
      t.hireDate,
      t.exitDate,
      t.status,
      t.yearOfService ?? "-",
      t.salaryRateType,
      t.salaryCurrency,
      Number(t.salaryRate),
      t.remark ?? "-",
      t.createdAt,
      t.updatedAt,
    ]),
  });

  const fileName = `${stamp("staff")}.xlsx`;

  await logAction({
    action: "EXPORT",
    entity: "Staff",
    schoolId,
    metadata: { format: "xlsx", count: staff.length },
  });

  return buildDownloadResult({
    fileName,
    mimeType: EXCEL_MIME_TYPE,
    buffer,
  });
}

export async function exportAttendanceToExcel(): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const attendance = await prisma.attendance.findMany({
    where: { schoolId },
    orderBy: { date: "desc" },
    take: 1000,
    select: {
      status: true,
      date: true,
      enrollment: {
        select: {
          student: { select: { name: true } },
          section: { select: { name: true } },
        },
      },
    },
  });

  const buffer = await buildExcelBuffer({
    sheetName: "Attendance",
    headers: ["Student", "Section", "Status", "Date"],
    rows: attendance.map((a) => [
      a.enrollment.student.name,
      a.enrollment.section.name,
      a.status,
      a.date,
    ]),
  });

  const fileName = `${stamp("attendance")}.xlsx`;

  await logAction({
    action: "EXPORT",
    entity: "Attendance",
    schoolId,
    metadata: { format: "xlsx", count: attendance.length },
  });

  return buildDownloadResult({
    fileName,
    mimeType: EXCEL_MIME_TYPE,
    buffer,
  });
}

export async function exportPaymentsToPDF(): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const locale = await getLocale();

  const [payments, tenant] = await Promise.all([
    prisma.invoice.findMany({
      where: { schoolId },
      orderBy: { createdAt: "desc" },
      take: 1000,
      select: {
        finalAmount: true,
        paidAmount: true,
        status: true,
        id: true,
        dueDate: true,
        student: { select: { name: true } },
      },
    }),
    prisma.tenant.findFirst({
      where: { id: schoolId },
      select: { currency: true },
    }),
  ]);

  const currency = tenant?.currency ?? Currency.USD;

  const total = payments.reduce(
    (sum, payment) => sum + Number(payment.finalAmount),
    0,
  );

  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: "Payment Summary Report",
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(
      new Date(),
    )} | Records: ${payments.length} | Total: ${formatMoney(total, currency)}`,
    headers: ["Invoice", "Student", "Due Date", "Status", "Final", "Paid"],
    rows: payments.map((payment) => [
      payment.id,
      payment.student.name,
      new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
        payment.dueDate,
      ),
      payment.status,
      formatMoney(Number(payment.finalAmount), currency),
      formatMoney(Number(payment.paidAmount), currency),
    ]),
  });

  const fileName = `${stamp("payments")}.pdf`;

  await logAction({
    action: "EXPORT",
    entity: "Payment",
    schoolId,
    metadata: { format: "pdf", count: payments.length, total },
  });

  return buildDownloadResult({
    fileName,
    mimeType: PDF_MIME_TYPE,
    buffer,
  });
}
