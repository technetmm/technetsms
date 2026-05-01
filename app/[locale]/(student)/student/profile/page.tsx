import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma/client";
import { requireRole } from "@/lib/permissions";
import { UserRole } from "@/app/generated/prisma/enums";
import { ProfileOverview } from "@/components/profile/profile-overview";
import {
  enumLabel,
  GENDER_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/enum-labels";
import { dateFormatter } from "@/lib/formatter";
import { getLocale } from "next-intl/server";

export default async function StudentProfilePage() {
  const session = await requireRole([UserRole.STUDENT]);
  const schoolId = session.user.schoolId;
  const locale = await getLocale();

  if (!schoolId) {
    redirect("/login");
  }

  const [user, studentProfile, studentStats] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        name: true,
        email: true,
        image: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        emailVerifiedAt: true,
        twoFactorEnabled: true,
      },
    }),
    prisma.student.findFirst({
      where: { userId: session.user.id, schoolId },
      select: {
        id: true,
        branch: { select: { name: true } },
        gender: true,
        dob: true,
        admissionDate: true,
        phone: true,
        address: true,
        status: true,
        fatherName: true,
        motherName: true,
      },
    }),
    prisma.student
      .findFirst({
        where: { userId: session.user.id, schoolId },
        select: { id: true },
      })
      .then(async (student) => {
        if (!student) return null;
        const [
          activeEnrollments,
          completedEnrollments,
          attendanceRecords,
          invoices,
        ] = await Promise.all([
          prisma.enrollment.count({
            where: {
              studentId: student.id,
              status: "ACTIVE",
              section: { schoolId },
            },
          }),
          prisma.enrollment.count({
            where: {
              studentId: student.id,
              status: "COMPLETED",
              section: { schoolId },
            },
          }),
          prisma.attendance.count({
            where: {
              enrollment: {
                studentId: student.id,
                section: { schoolId },
              },
            },
          }),
          prisma.invoice.count({
            where: {
              studentId: student.id,
              schoolId,
            },
          }),
        ]);
        return {
          activeEnrollments,
          completedEnrollments,
          attendanceRecords,
          invoices,
        };
      }),
  ]);

  if (!user) {
    redirect("/login");
  }

  return (
    <ProfileOverview
      heading="Student Profile"
      description="Review your account details and linked student profile."
      user={user}
      accountDetails={[
        {
          label: "Email Verification",
          value: user.emailVerifiedAt ? "Verified" : "Pending",
        },
        {
          label: "Two-Factor Auth",
          value: user.twoFactorEnabled ? "Enabled" : "Disabled",
        },
        {
          label: "Joined",
          value: dateFormatter(locale).format(user.createdAt),
        },
        {
          label: "Last Updated",
          value: dateFormatter(locale).format(user.updatedAt),
        },
      ]}
      profileDetails={[
        {
          label: "Phone",
          value: studentProfile?.phone ?? "-",
        },
        {
          label: "Student Status",
          value: studentProfile?.status
            ? enumLabel(studentProfile.status, STUDENT_STATUS_LABELS)
            : "-",
        },
        {
          label: "Branch",
          value: studentProfile?.branch?.name ?? "-",
        },
        {
          label: "Gender",
          value: studentProfile?.gender
            ? enumLabel(studentProfile.gender, GENDER_LABELS)
            : "-",
        },
        {
          label: "Date of Birth",
          value: studentProfile?.dob
            ? dateFormatter(locale).format(studentProfile.dob)
            : "-",
        },
        {
          label: "Admission Date",
          value: studentProfile?.admissionDate
            ? dateFormatter(locale).format(studentProfile.admissionDate)
            : "-",
        },
        {
          label: "Address",
          value: studentProfile?.address ?? "-",
        },
        {
          label: "Father's Name",
          value: studentProfile?.fatherName ?? "-",
        },
        {
          label: "Mother's Name",
          value: studentProfile?.motherName ?? "-",
        },
      ]}
      stats={[
        {
          label: "Active Enrollments",
          value: String(studentStats?.activeEnrollments ?? 0),
        },
        {
          label: "Completed Enrollments",
          value: String(studentStats?.completedEnrollments ?? 0),
        },
        {
          label: "Attendance Records",
          value: String(studentStats?.attendanceRecords ?? 0),
        },
        {
          label: "Invoices",
          value: String(studentStats?.invoices ?? 0),
        },
      ]}
      settingsBasePath="/student/settings"
    />
  );
}
