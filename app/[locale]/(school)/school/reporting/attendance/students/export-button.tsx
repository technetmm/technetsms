"use client";

import { Button } from "@/components/ui/button";
import { downloadExcel } from "@/lib/export/excel";
import { exportStudentAttendanceToExcel } from "@/lib/export/excel";
import { Download } from "lucide-react";

interface ExportButtonProps {
  studentName: string;
  sections: Array<{ id: string; name: string; className: string; enrollmentId: string }>;
  attendanceMap: Record<string, Record<number, string>>;
  timetableMap: Record<string, Set<string>>;
  daysArray: number[];
  month: number;
  year: number;
}

export function ExportStudentAttendanceButton({
  studentName,
  sections,
  attendanceMap,
  timetableMap,
  daysArray,
  month,
  year,
}: ExportButtonProps) {
  const handleExport = async () => {
    try {
      const buffer = await exportStudentAttendanceToExcel({
        studentName,
        sections,
        attendanceMap,
        timetableMap,
        daysArray,
        month,
        year,
      });

      const monthNames = [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
      ];
      
      const filename = `${studentName.replace(/\s+/g, '_')}_Attendance_${monthNames[month - 1]}_${year}.xlsx`;
      downloadExcel(buffer, filename);
    } catch (error) {
      console.error("Error exporting to Excel:", error);
    }
  };

  return (
    <Button onClick={handleExport} variant="outline" size="sm">
      <Download className="h-4 w-4 mr-2" />
      Export to Excel
    </Button>
  );
}
