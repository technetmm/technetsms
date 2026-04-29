import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { AttendanceEditForm } from "@/components/attendance/attendance-edit-form";
import {
  getTeacherAttendanceEditData,
  updateTeacherAttendance,
} from "@/app/(teacher)/teacher/actions";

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
        actions={
          <Button asChild variant="outline">
            <Link href="/teacher/attendance">Back</Link>
          </Button>
        }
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
        }}
      />
    </div>
  );
}

