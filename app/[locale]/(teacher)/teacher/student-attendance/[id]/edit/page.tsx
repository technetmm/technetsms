import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { AttendanceEditForm } from "@/components/attendance/attendance-edit-form";
import {
  getTeacherAttendanceEditData,
  updateTeacherAttendance,
} from "@/app/(teacher)/teacher/actions";
import { BackButton } from "@/components/shared/back-button";

export default async function EditTeacherAttendancePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!id) notFound();

  const attendance = await getTeacherAttendanceEditData(id);
  if (!attendance) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit attendance"
        description="Update status or remark for this attendance record."
        actions={<BackButton variant="outline" />}
      />

      <AttendanceEditForm
        title="Attendance"
        backHref="/teacher/attendance"
        action={updateTeacherAttendance}
        attendance={{
          id: attendance.id,
          date: attendance.date,
          status: attendance.status,
          remark: attendance.remark,
          personLabel: attendance.enrollment.student.name,
          sectionLabel: `${attendance.enrollment.section.class.name} • ${attendance.enrollment.section.name}`,
          requiresLeaveStatus: attendance.requiresLeaveStatus,
        }}
      />
    </div>
  );
}
