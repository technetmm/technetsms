import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { AttendanceEditForm } from "@/components/attendance/attendance-edit-form";
import {
  getStudentAttendanceEditData,
  updateStudentAttendance,
} from "@/app/(school)/school/enrollments/actions";
import { requireSchoolAdmin } from "@/lib/permissions";

export default async function EditStudentAttendancePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSchoolAdmin();
  const { id } = await params;
  if (!id) notFound();

  const attendance = await getStudentAttendanceEditData(id);
  if (!attendance) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit attendance"
        description="Update status or remark for this attendance record."
        actions={
          <Button asChild variant="outline">
            <Link href="/school/attendance">Back</Link>
          </Button>
        }
      />

      <AttendanceEditForm
        title="Attendance"
        backHref="/school/attendance"
        action={updateStudentAttendance}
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

