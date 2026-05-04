import { NextRequest } from "next/server";
import { getServerAuth } from "@/auth";
import { prisma } from "@/lib/prisma/client";
import { buildInvoicePdfBuffer } from "@/lib/export/invoice-pdf";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{ id: string; locale: string }>;
  },
) {
  const session = await getServerAuth();
  if (!session?.user?.schoolId) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { id, locale } = await context.params;
  const { searchParams } = new URL(request.url);
  const receipt = searchParams.get("receipt") === "1";
  const invoice = await prisma.invoice.findFirst({
    where: { id, schoolId: session.user.schoolId },
    select: {
      id: true,
      createdAt: true,
      dueDate: true,
      originalAmount: true,
      discount: true,
      finalAmount: true,
      paidAmount: true,
      status: true,
      tenant: { select: { name: true, currency: true } },
      student: {
        select: {
          id: true,
          name: true,
          otherName: true,
          enrollments: {
            where: { status: "ACTIVE" },
            select: {
              section: {
                select: {
                  name: true,
                  capacity: true,
                  class: { select: { name: true, fee: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!invoice) {
    return new Response("Invoice not found", { status: 404 });
  }

  const pdf = await buildInvoicePdfBuffer({
    locale,
    schoolName: invoice.tenant.name,
    currency: invoice.tenant.currency,
    invoiceId: invoice.id,
    studentId: invoice.student.id,
    createdAt: invoice.createdAt,
    dueDate: invoice.dueDate,
    studentName:
      locale.startsWith("my") && invoice.student.otherName
        ? invoice.student.otherName
        : invoice.student.name,
    enrollments: invoice.student.enrollments,
    originalAmount: Number(invoice.originalAmount),
    discount: Number(invoice.discount),
    finalAmount: Number(invoice.finalAmount),
    paidAmount: Number(invoice.paidAmount),
    status: invoice.status,
    receipt,
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename=${receipt ? "receipt" : "invoice"}-${invoice.id.slice(0, 8)}-${invoice.createdAt.toISOString()}.pdf; filename*=UTF-8''${receipt ? "receipt" : "invoice"}-${invoice.id.slice(0, 8)}-${Date.now()}.pdf`,
      "Cache-Control": "no-store",
    },
  });
}
