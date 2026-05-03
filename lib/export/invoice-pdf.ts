import puppeteer from "puppeteer";
import { Currency, PaymentStatus } from "@/app/generated/prisma/enums";
import { getPdfFontPath } from "@/lib/export/pdf-font";
import { enumLabel, PAYMENT_STATUS_LABELS } from "../enum-labels";

type InvoicePdfInput = {
  locale: string;
  schoolName: string;
  currency: Currency;
  invoiceId: string;
  createdAt: Date;
  dueDate: Date;
  studentName: string;
  sectionName: string;
  className: string;
  originalAmount: number;
  discount: number;
  finalAmount: number;
  paidAmount: number;
  status: string;
};

type InvoicePdfLabels = {
  invoiceTitle: string;
  schoolFallback: string;
  invoiceNo: string;
  issueDate: string;
  dueDate: string;
  billedTo: string;
  contactInfoUnavailable: string;
  description: string;
  qty: string;
  unitPrice: string;
  total: string;
  tuitionFee: string;
  tuitionFeeDiscountApplied: string;
  subtotal: string;
  discount: string;
  paid: string;
  balanceDue: string;
  status: string;
  paymentInformation: string;
  paymentReferenceNote: string;
  accountDetailsNote: string;
  thankYouNote: string;
};

const EN_LABELS: InvoicePdfLabels = {
  invoiceTitle: "INVOICE",
  schoolFallback: "School",
  invoiceNo: "Invoice No",
  issueDate: "Issue Date",
  dueDate: "Due Date",
  billedTo: "BILLED TO",
  contactInfoUnavailable: "Contact information unavailable",
  description: "DESCRIPTION",
  qty: "QTY",
  unitPrice: "UNIT PRICE",
  total: "TOTAL",
  tuitionFee: "Tuition fee",
  tuitionFeeDiscountApplied: "Tuition fee (discount applied)",
  subtotal: "Subtotal",
  discount: "Discount",
  paid: "Paid",
  balanceDue: "Balance Due",
  status: "Status",
  paymentInformation: "PAYMENT INFORMATION",
  paymentReferenceNote: "Please include invoice number in payment reference.",
  accountDetailsNote: "Account details available from school administration.",
  thankYouNote: "Thank you for your payment.",
};

const MY_LABELS: InvoicePdfLabels = {
  invoiceTitle: "ငွေတောင်းခံလွှာ",
  schoolFallback: "ကျောင်း",
  invoiceNo: "ဘောက်ချာအမှတ်",
  issueDate: "ထုတ်သည့်ရက်",
  dueDate: "နောက်ဆုံးပေးချေရက်",
  billedTo: "ငွေတောင်းခံသူ",
  contactInfoUnavailable: "ဆက်သွယ်ရန်အချက်အလက် မရရှိပါ",
  description: "အကြောင်းအရာ",
  qty: "အရေအတွက်",
  unitPrice: "တစ်ယူနစ်တန်ဖိုး",
  total: "စုစုပေါင်း",
  tuitionFee: "သင်တန်းကြေး",
  tuitionFeeDiscountApplied: "သင်တန်းကြေး (လျှော့စျေးနှင့်)",
  subtotal: "စုစုပေါင်း",
  discount: "လျှော့စျေး",
  paid: "ပေးချေပြီး",
  balanceDue: "ကျန်ငွေ",
  status: "အခြေအနေ",
  paymentInformation: "ငွေပေးချေမှု အချက်အလက်",
  paymentReferenceNote:
    "ငွေပေးချေရာတွင် ဘောက်ချာအမှတ်ကို ကိုးကားချက်အဖြစ်ထည့်ပါ။",
  accountDetailsNote: "အကောင့်အသေးစိတ်ကို ကျောင်းအုပ်ချုပ်ရေးထံမှ ရယူနိုင်သည်။",
  thankYouNote: "ပေးချေမှုအတွက် ကျေးဇူးတင်ပါသည်။",
};

const STATUS_LABELS_BY_LOCALE: Record<string, Record<string, string>> = {
  my: {
    UNPAID: "မပေးချေရသေး",
    PARTIAL: "တစ်စိတ်တစ်ပိုင်းပေးချေပြီး",
    PAID: "ပေးချေပြီး",
  },
};

function resolveLocaleLabels(locale: string) {
  return locale.startsWith("my") ? MY_LABELS : EN_LABELS;
}

function formatCurrency(amount: number, currency: Currency, locale: string) {
  return new Intl.NumberFormat(locale || "en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatStatus(value: string, locale: string) {
  const normalizedLocale = locale.split("-")[0];
  const localized = STATUS_LABELS_BY_LOCALE[normalizedLocale]?.[value];
  if (localized) return localized;
  return enumLabel(value as PaymentStatus, PAYMENT_STATUS_LABELS);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildInvoiceHtml(input: InvoicePdfInput) {
  const labels = resolveLocaleLabels(input.locale);
  const fontPath = getPdfFontPath(input.locale);
  if (!fontPath) {
    throw new Error("Unable to resolve bundled TTF font for PDF rendering.");
  }

  const remaining = Math.max(0, input.finalAmount - input.paidAmount);
  const issueDate = new Intl.DateTimeFormat(input.locale || "en-US", {
    dateStyle: "medium",
  }).format(input.createdAt);
  const dueDate = new Intl.DateTimeFormat(input.locale || "en-US", {
    dateStyle: "medium",
  }).format(input.dueDate);

  const invoiceStatus = formatStatus(input.status, input.locale);
  const isPaid = input.status === PaymentStatus.PAID;
  const feeLabel =
    input.discount > 0 ? labels.tuitionFeeDiscountApplied : labels.tuitionFee;

  const statusBg = isPaid ? "#CCFBF1" : "#FEF3C7";
  const statusColor = isPaid ? "#0F766E" : "#B45309";

  return `<!doctype html>
<html lang="${escapeHtml(input.locale)}">
  <head>
    <meta charset="utf-8" />
    <style>
      @font-face {
        font-family: "InvoiceFont";
        src: url("file://${fontPath}") format("truetype");
        font-weight: 100 900;
        font-style: normal;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        color: #111827;
        font-family: "InvoiceFont", sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      .page {
        width: 210mm;
        min-height: 297mm;
        padding: 12mm;
      }
      .top {
        display: flex;
        justify-content: space-between;
        gap: 12mm;
      }
      .top-left {
        display: flex;
        align-items: flex-start;
        gap: 4mm;
      }
      .accent {
        width: 2.5mm;
        height: 18mm;
        background: #0f766e;
      }
      .title {
        margin: 0;
        font-size: ${input.locale === "my" ? "14mm" : "20mm"};
        line-height: 0.9;
        letter-spacing: 0.5px;
      }
      .top-right {
        text-align: right;
        font-size: 10px;
      }
      .school {
        font-size: 18px;
        font-weight: 700;
        margin-bottom: 4px;
      }
      .muted {
        color: #6b7280;
      }
      .divider {
        margin: 7mm 0;
        border-top: 1px solid #d1d5db;
      }
      .label {
        color: #6b7280;
        font-size: 10px;
        margin-bottom: 3px;
        font-weight: 700;
        letter-spacing: 0.3px;
      }
      .billed-name {
        font-size: 14px;
        font-weight: 700;
      }
      .billed-meta {
        font-size: 11px;
        margin-top: 3px;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th {
        background: #f3f4f6;
        font-size: 10px;
        text-align: left;
        padding: 8px;
      }
      td {
        border: 1px solid #d1d5db;
        font-size: 11px;
        padding: 8px;
      }
      .text-right {
        text-align: right;
      }
      .totals {
        width: 80mm;
        margin-left: auto;
        margin-top: 6mm;
        font-size: 11px;
      }
      .totals-row {
        display: flex;
        justify-content: space-between;
        padding: 2px 0;
      }
      .totals-final {
        border-top: 1px solid #d1d5db;
        margin-top: 3px;
        padding-top: 5px;
        font-size: 13px;
        font-weight: 700;
      }
      .status-pill {
        margin-top: 5mm;
        background: ${statusBg};
        color: ${statusColor};
        text-align: center;
        padding: 5px 8px;
        border-radius: 6px;
        font-weight: 700;
        font-size: 11px;
      }
      .footer {
        margin-top: 12mm;
        border-top: 1px solid #d1d5db;
        padding-top: 4mm;
        display: flex;
        justify-content: space-between;
        gap: 8mm;
      }
      .footer-title {
        font-size: 10px;
        font-weight: 700;
        margin-bottom: 4px;
      }
      .footer-note {
        font-size: 9px;
        color: #6b7280;
        line-height: 1.45;
      }
      .thanks {
        align-self: flex-start;
        font-size: 9px;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <div class="page">
      <section class="top">
        <div class="top-left">
          <div class="accent"></div>
          <h1 class="title">${escapeHtml(labels.invoiceTitle)}</h1>
        </div>
        <div class="top-right">
          <div class="school">${escapeHtml(input.schoolName || labels.schoolFallback)}</div>
          <div class="muted">${escapeHtml(labels.invoiceNo)}: ${escapeHtml(input.invoiceId.slice(0, 8).toUpperCase())}</div>
          <div class="muted">${escapeHtml(labels.issueDate)}: ${escapeHtml(issueDate)}</div>
          <div class="muted">${escapeHtml(labels.dueDate)}: ${escapeHtml(dueDate)}</div>
        </div>
      </section>

      <div class="divider"></div>

      <section>
        <div class="label">${escapeHtml(labels.billedTo)}</div>
        <div class="billed-name">${escapeHtml(input.studentName)}</div>
        <div class="billed-meta">${escapeHtml(`${input.className} / ${input.sectionName}`)}</div>
        <div class="footer-note">${escapeHtml(labels.contactInfoUnavailable)}</div>
      </section>

      <div class="divider"></div>

      <section>
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(labels.description)}</th>
              <th class="text-right">${escapeHtml(labels.qty)}</th>
              <th class="text-right">${escapeHtml(labels.unitPrice)}</th>
              <th class="text-right">${escapeHtml(labels.total)}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>${escapeHtml(feeLabel)}</td>
              <td class="text-right">1</td>
              <td class="text-right">${escapeHtml(formatCurrency(input.originalAmount, input.currency, input.locale))}</td>
              <td class="text-right">${escapeHtml(formatCurrency(input.originalAmount, input.currency, input.locale))}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="totals">
        <div class="totals-row"><span>${escapeHtml(labels.subtotal)}</span><span>${escapeHtml(formatCurrency(input.originalAmount, input.currency, input.locale))}</span></div>
        <div class="totals-row"><span>${escapeHtml(labels.discount)}</span><span>-${escapeHtml(formatCurrency(input.discount, input.currency, input.locale))}</span></div>
        <div class="totals-row"><span>${escapeHtml(labels.paid)}</span><span>${escapeHtml(formatCurrency(input.paidAmount, input.currency, input.locale))}</span></div>
        <div class="totals-row totals-final"><span>${escapeHtml(labels.balanceDue)}</span><span>${escapeHtml(formatCurrency(remaining, input.currency, input.locale))}</span></div>
        <div class="status-pill">${escapeHtml(labels.status)}: ${escapeHtml(invoiceStatus)}</div>
      </section>

      <section class="footer">
        <div>
          <div class="footer-title">${escapeHtml(labels.paymentInformation)}</div>
          <div class="footer-note">${escapeHtml(labels.paymentReferenceNote)}</div>
          <div class="footer-note">${escapeHtml(labels.accountDetailsNote)}</div>
        </div>
        <div class="thanks">${escapeHtml(labels.thankYouNote)}</div>
      </section>
    </div>
  </body>
</html>`;
}

export async function buildInvoicePdfBuffer(input: InvoicePdfInput) {
  const html = buildInvoiceHtml(input);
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
