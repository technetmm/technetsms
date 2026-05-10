import ExcelJS from "exceljs";

export function downloadExcel(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function buildExcelBuffer({
  sheetName,
  headers,
  rows,
  cellColors,
  textColors,
}: {
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number | Date | null>>;
  cellColors?: Array<Array<string | null>>;
  textColors?: Array<Array<string | null>>;
}) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);

  worksheet.addRow(headers);
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, size: 12 };
  headerRow.alignment = {
    vertical: "middle",
    horizontal: "center",
  };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE5E7EB' }
  };

  for (const row of rows) {
    worksheet.addRow(row);
  }

  worksheet.columns = headers.map((header) => ({
    header,
    key: header,
    width: Math.max(16, header.length + 4),
    style: {
      alignment: {
        horizontal: "center",
        vertical: "middle",
      },
    },
  }));

  worksheet.eachRow((row, rowNumber) => {
    row.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.font = {
        size: 12,
      };
      
      // Apply cell colors if provided
      if (rowNumber > 1 && cellColors && cellColors[rowNumber - 2] && cellColors[rowNumber - 2][colNumber - 1]) {
        const color = cellColors[rowNumber - 2][colNumber - 1];
        if (color) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: color }
          };
        }
      }
      
      // Apply text colors if provided
      if (rowNumber > 1 && textColors && textColors[rowNumber - 2] && textColors[rowNumber - 2][colNumber - 1]) {
        const textColor = textColors[rowNumber - 2][colNumber - 1];
        if (textColor) {
          cell.font = {
            size: 12,
            color: { argb: textColor }
          };
        }
      }
      
      if (rowNumber > 1 && cell.value instanceof Date) {
        cell.numFmt = "yyyy-mm-dd";
      }
    });
  });

  return workbook.xlsx.writeBuffer();
}

export async function exportStaffAttendanceToExcel({
  staffName,
  sections,
  attendanceMap,
  timetableMap,
  daysArray,
  month,
  year,
}: {
  staffName: string;
  sections: Array<{ id: string; name: string; className: string }>;
  attendanceMap: Record<string, Record<number, string>>;
  timetableMap: Record<string, Set<string>>;
  daysArray: number[];
  month: number;
  year: number;
}) {
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  
  const sheetName = `${staffName} - ${monthNames[month - 1]} ${year}`;
  
  const headers = ["Section", ...daysArray.map(day => day.toString()), "Present", "Absent", "Late", "Leave", "Replacement"];
  
  const rows: Array<Array<string | number>> = [];
  const cellColors: Array<Array<string | null>> = [];
  const textColors: Array<Array<string | null>> = [];
  
  sections.forEach((section) => {
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let replacementCount = 0;
    
    const sectionRecords = attendanceMap[section.id] || {};
    const row: Array<string | number> = [`${section.className} - ${section.name}`];
    const colorRow: Array<string | null> = [null]; // Section name column - no color
    const textColorRow: Array<string | null> = [null]; // Section name column - default color
    
    daysArray.forEach((day) => {
      const status = sectionRecords[day];
      if (status === "PRESENT") presentCount++;
      if (status === "ABSENT") absentCount++;
      if (status === "LATE") lateCount++;
      if (status === "LEAVE") leaveCount++;
      
      const date = new Date(Date.UTC(year, month - 1, day));
      const dayOfWeekMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      const dayOfWeekStr = dayOfWeekMap[date.getUTCDay()];
      const hasTimetable = timetableMap[section.id]?.has(dayOfWeekStr);
      
      if (status === "PRESENT" && !hasTimetable) replacementCount++;
      
      const getStatusLabel = (status: string, hasTimetable: boolean) => {
        if (!status) return "-";
        if (status === "PRESENT" && !hasTimetable) return "R";
        
        switch (status) {
          case "PRESENT": return "P";
          case "ABSENT": return "A";
          case "LATE": return "L";
          case "LEAVE": return "V";
          default: return "-";
        }
      };
      
      // Determine cell color based only on timetable
      let cellColor: string | null = null;
      if (hasTimetable) {
        cellColor = "FFECFEFF"; // Light cyan for timetable days
      }
      
      // Determine text color based on status
      let textColor: string | null = null;
      if (status) {
        if (status === "PRESENT" && !hasTimetable) {
          textColor = "FF9333EA"; // Purple for replacement
        } else if (status === "PRESENT") {
          textColor = "FF16A34A"; // Green for present
        } else if (status === "ABSENT") {
          textColor = "FFDC2626"; // Red for absent
        } else if (status === "LATE") {
          textColor = "FFCA8A04"; // Yellow for late
        } else if (status === "LEAVE") {
          textColor = "FF2563EB"; // Blue for leave
        }
      }
      
      row.push(status ? getStatusLabel(status, hasTimetable) : "-");
      colorRow.push(cellColor);
      textColorRow.push(textColor);
    });
    
    // Summary columns have no background color and colored text
    colorRow.push(null, null, null, null, null);
    textColorRow.push("FF16A34A", "FFDC2626", "FFCA8A04", "FF2563EB", "FF9333EA"); // Green, Red, Yellow, Blue, Purple
    
    row.push(presentCount, absentCount, lateCount, leaveCount, replacementCount);
    rows.push(row);
    cellColors.push(colorRow);
    textColors.push(textColorRow);
  });
  
  // Add description rows at the end
  rows.push(
    [], // Empty row for spacing
    ["Description:"], // Description header
    ["Present", "P"], // Present status
    ["Absent", "A"], // Absent status
    ["Late", "L"], // Late status
    ["Leave", "V"], // Leave status
    ["Replacement", "R"] // Replacement status
  );

  // Add empty cellColors and textColors for the description rows
  for (let i = 0; i < 7; i++) {
    cellColors.push([]);
    textColors.push([]);
  }

  return buildExcelBuffer({
    sheetName,
    headers,
    rows,
    cellColors,
    textColors,
  });
}

export async function exportStudentAttendanceToExcel({
  studentName,
  sections,
  attendanceMap,
  timetableMap,
  daysArray,
  month,
  year,
}: {
  studentName: string;
  sections: Array<{ id: string; name: string; className: string; enrollmentId: string }>;
  attendanceMap: Record<string, Record<number, string>>;
  timetableMap: Record<string, Set<string>>;
  daysArray: number[];
  month: number;
  year: number;
}) {
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  
  const sheetName = `${studentName} - ${monthNames[month - 1]} ${year}`;
  
  const headers = ["Section", ...daysArray.map(day => day.toString()), "Present", "Absent", "Late", "Leave", "Replacement"];
  
  const rows: Array<Array<string | number>> = [];
  const cellColors: Array<Array<string | null>> = [];
  const textColors: Array<Array<string | null>> = [];
  
  sections.forEach((section) => {
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let leaveCount = 0;
    let replacementCount = 0;
    
    const sectionRecords = attendanceMap[section.enrollmentId] || {};
    const row: Array<string | number> = [`${section.className} - ${section.name}`];
    const colorRow: Array<string | null> = [null]; // Section name column - no color
    const textColorRow: Array<string | null> = [null]; // Section name column - default color
    
    daysArray.forEach((day) => {
      const status = sectionRecords[day];
      if (status === "PRESENT") presentCount++;
      if (status === "ABSENT") absentCount++;
      if (status === "LATE") lateCount++;
      if (status === "LEAVE") leaveCount++;
      
      const date = new Date(Date.UTC(year, month - 1, day));
      const dayOfWeekMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      const dayOfWeekStr = dayOfWeekMap[date.getUTCDay()];
      const hasTimetable = timetableMap[section.id]?.has(dayOfWeekStr);
      
      if (status === "PRESENT" && !hasTimetable) replacementCount++;
      
      const getStatusLabel = (status: string, hasTimetable: boolean) => {
        if (!status) return "-";
        if (status === "PRESENT" && !hasTimetable) return "R";
        
        switch (status) {
          case "PRESENT": return "P";
          case "ABSENT": return "A";
          case "LATE": return "L";
          case "LEAVE": return "V";
          default: return "-";
        }
      };
      
      // Determine cell color based only on timetable
      let cellColor: string | null = null;
      if (hasTimetable) {
        cellColor = "FFECFEFF"; // Light cyan for timetable days
      }
      
      // Determine text color based on status
      let textColor: string | null = null;
      if (status) {
        if (status === "PRESENT" && !hasTimetable) {
          textColor = "FF9333EA"; // Purple for replacement
        } else if (status === "PRESENT") {
          textColor = "FF16A34A"; // Green for present
        } else if (status === "ABSENT") {
          textColor = "FFDC2626"; // Red for absent
        } else if (status === "LATE") {
          textColor = "FFCA8A04"; // Yellow for late
        } else if (status === "LEAVE") {
          textColor = "FF2563EB"; // Blue for leave
        }
      }
      
      row.push(status ? getStatusLabel(status, hasTimetable) : "-");
      colorRow.push(cellColor);
      textColorRow.push(textColor);
    });
    
    // Summary columns have no background color and colored text
    colorRow.push(null, null, null, null, null);
    textColorRow.push("FF16A34A", "FFDC2626", "FFCA8A04", "FF2563EB", "FF9333EA"); // Green, Red, Yellow, Blue, Purple
    
    row.push(presentCount, absentCount, lateCount, leaveCount, replacementCount);
    rows.push(row);
    cellColors.push(colorRow);
    textColors.push(textColorRow);
  });
  
  // Add description rows at the end
  rows.push(
    [], // Empty row for spacing
    ["Description:"], // Description header
    ["Present", "P"], // Present status
    ["Absent", "A"], // Absent status
    ["Late", "L"], // Late status
    ["Leave", "V"], // Leave status
    ["Replacement", "R"] // Replacement status
  );

  // Add empty cellColors and textColors for the description rows
  for (let i = 0; i < 7; i++) {
    cellColors.push([]);
    textColors.push([]);
  }

  return buildExcelBuffer({
    sheetName,
    headers,
    rows,
    cellColors,
    textColors,
  });
}
