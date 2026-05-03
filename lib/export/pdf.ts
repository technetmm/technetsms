import puppeteer from "puppeteer";
import { getPdfFontPath } from "@/lib/export/pdf-font";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildSimpleTableHtml({
  title,
  subtitle,
  headers,
  rows,
  locale,
}: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: string[][];
  locale: string;
}) {
  const fontPath = getPdfFontPath(locale);
  if (!fontPath) {
    throw new Error("Unable to resolve bundled TTF font for PDF rendering.");
  }

  const headHtml = headers
    .map((header) => `<th>${escapeHtml(header)}</th>`)
    .join("");
  const rowsHtml = rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="${escapeHtml(locale)}">
  <head>
    <meta charset="utf-8" />
    <style>
      @font-face {
        font-family: "PdfExportFont";
        src: url("file://${fontPath}") format("truetype");
        font-weight: 100 900;
        font-style: normal;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: "PdfExportFont", sans-serif;
        color: #111827;
      }
      .page {
        width: 210mm;
        min-height: 297mm;
        padding: 12mm;
      }
      h1 {
        margin: 0;
        font-size: 24px;
        line-height: 1.2;
      }
      .subtitle {
        margin-top: 6px;
        font-size: 11px;
        color: #6b7280;
      }
      table {
        margin-top: 10mm;
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
      }
      th, td {
        border: 1px solid #d1d5db;
        padding: 8px;
        font-size: 10px;
        vertical-align: top;
        word-break: break-word;
      }
      th {
        background: #f3f4f6;
        font-weight: 700;
      }
    </style>
  </head>
  <body>
    <div class="page">
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : ""}
      <table>
        <thead><tr>${headHtml}</tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  </body>
</html>`;
}

export async function buildSimpleTablePdfBuffer({
  title,
  subtitle,
  headers,
  rows,
  locale = "en",
}: {
  title: string;
  subtitle?: string;
  headers: string[];
  rows: string[][];
  locale?: string;
}) {
  const html = buildSimpleTableHtml({ title, subtitle, headers, rows, locale });
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;

  const browser = await puppeteer.launch({
    headless: true,
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    args: ["--allow-file-access-from-files", "--no-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle0" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}
