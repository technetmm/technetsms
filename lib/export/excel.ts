import ExcelJS from "exceljs";

export async function buildExcelBuffer({
  sheetName,
  headers,
  rows,
}: {
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number | Date | null>>;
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
    row.eachCell((cell) => {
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
      if (rowNumber > 1 && cell.value instanceof Date) {
        cell.numFmt = "yyyy-mm-dd";
      }
    });
  });

  return workbook.xlsx.writeBuffer();
}
