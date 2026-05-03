import PDFDocument from "pdfkit";
import { getPdfFontPath } from "@/lib/export/pdf-font";

export async function buildSimpleTablePdfBuffer({
  title,
  subtitle,
  headers,
  rows,
}: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: string[][];
}) {
  const fontPath = getPdfFontPath();
  if (!fontPath) {
    throw new Error("Unable to resolve bundled TTF font for PDF rendering.");
  }
  const doc = new PDFDocument({ margin: 40, size: "A4", font: fontPath });

  const chunks: Buffer[] = [];

  const bufferPromise = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.fontSize(18).text(title, { align: "left" });
  if (subtitle) {
    doc.moveDown(0.2);
    doc.fontSize(10).fillColor("#666").text(subtitle);
    doc.fillColor("#000");
  }
  doc.moveDown(1);

  const tableCapableDoc = doc as typeof doc & {
    table?: (options: {
      data: string[][];
      defaultStyle?: { border?: number | boolean };
      columnStyles?: Array<number | "*">;
      rowStyles?:
        | { border?: number | boolean }
        | ((rowIndex: number) => { border?: number | boolean });
    }) => unknown;
  };

  if (typeof tableCapableDoc.table !== "function") {
    throw new Error("doc.table is not available in the current PDF runtime.");
  }

  const data = [headers, ...rows];
  tableCapableDoc.table({
    data,
    defaultStyle: { border: 1, align: "center" },
    columnStyles: Array.from({ length: headers.length }, () => "*"),
    rowStyles: (rowIndex) => (rowIndex === 0 ? { border: 1 } : { border: 1 }),
  });

  doc.end();
  return bufferPromise;
}
