"use server";

import { getServerAuth } from "@/auth";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { TransferStatus, TransferType } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { emptyToNull, formDataToObject } from "@/lib/form-utils";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { paginateQuery } from "@/lib/pagination";
import { containsInsensitive } from "@/lib/table-filters";
import { TransferService } from "@/lib/modules/transfers/services/transfer.service";
import {
  createTransferSchema,
  approveTransferSchema,
  rejectTransferSchema,
} from "@/lib/modules/transfers/transfer.validation";

export type TransferActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export type TransferTableFilters = {
  q?: string;
  status?: TransferStatus;
};

export async function getPaginatedTransfers({
  page,
  filters,
}: {
  page: number;
  filters?: TransferTableFilters;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Record<string, unknown> = {
    tenantId: schoolId,
    transferType: TransferType.STUDENT, // Keeping it to individual transfers for now
  };

  if (filters?.status) {
    where.status = filters.status;
  }

  if (filters?.q) {
    where.OR = [
      { student: { name: containsInsensitive(filters.q) } },
      { fromSection: { name: containsInsensitive(filters.q) } },
      { toSection: { name: containsInsensitive(filters.q) } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.sectionTransfer.count({ where }),
    query: ({ skip, take }) =>
      prisma.sectionTransfer.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          status: true,
          effectiveDate: true,
          reason: true,
          createdAt: true,
          student: {
            select: {
              id: true,
              name: true,
              phone: true,
            },
          },
          fromSection: {
            select: {
              id: true,
              name: true,
              class: {
                select: {
                  name: true,
                },
              },
            },
          },
          toSection: {
            select: {
              id: true,
              name: true,
              class: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      }),
  });
}

export async function getTransferFormOptions() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const [students, sections] = await Promise.all([
    prisma.student.findMany({
      where: { schoolId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        enrollments: {
          where: { status: "ACTIVE" },
          select: { sectionId: true },
        },
      },
    }),
    prisma.section.findMany({
      where: { schoolId },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        class: { select: { name: true } },
      },
    }),
  ]);

  return { students, sections };
}

export async function getTransferDetails(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const transfer = await prisma.sectionTransfer.findFirst({
    where: { id, tenantId: schoolId },
    include: {
      student: { select: { name: true, id: true } },
      fromSection: { select: { name: true, id: true, class: { select: { name: true } } } },
      toSection: { select: { name: true, id: true, class: { select: { name: true } } } },
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
  });

  return transfer;
}

export async function createTransferAction(
  _prevState: TransferActionState,
  formData: FormData,
): Promise<TransferActionState> {
  const auth = await getServerAuth();
  if (!auth?.user?.id) {
    return { status: "error", message: "Unauthorized.", msgID: Date.now() };
  }
  const userId = auth.user.id;
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = createTransferSchema.safeParse({
    ...raw,
    notes: emptyToNull(raw.notes as string | undefined),
    reason: emptyToNull(raw.reason as string | undefined),
    transferType: TransferType.STUDENT,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await TransferService.createTransferRequest(schoolId, parsed.data, userId);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unable to request transfer.";
    return { status: "error", message, msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/section-transfers");
  return {
    status: "success",
    message: "Transfer requested successfully.",
    msgID: Date.now(),
  };
}

export async function approveTransferAction(
  _prevState: TransferActionState,
  formData: FormData,
): Promise<TransferActionState> {
  const auth = await getServerAuth();
  if (!auth?.user?.id) {
    return { status: "error", message: "Unauthorized.", msgID: Date.now() };
  }
  const userId = auth.user.id;
  const schoolId = await requireTenant();

  const id = String(formData.get("id") || "");
  const notes = emptyToNull(String(formData.get("notes") || ""));

  const parsed = approveTransferSchema.safeParse({ notes });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await TransferService.approveTransfer(schoolId, id, userId, parsed.data);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unable to approve transfer.";
    return { status: "error", message, msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/section-transfers");
  revalidateLocalizedPath(`/school/section-transfers/${id}`);
  return {
    status: "success",
    message: "Transfer approved successfully.",
    msgID: Date.now(),
  };
}

export async function rejectTransferAction(
  _prevState: TransferActionState,
  formData: FormData,
): Promise<TransferActionState> {
  const schoolId = await requireTenant();
  const id = String(formData.get("id") || "");
  const reason = String(formData.get("reason") || "");

  const parsed = rejectTransferSchema.safeParse({ reason });
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await TransferService.rejectTransfer(schoolId, id, parsed.data);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unable to reject transfer.";
    return { status: "error", message, msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/section-transfers");
  revalidateLocalizedPath(`/school/section-transfers/${id}`);
  return {
    status: "success",
    message: "Transfer rejected successfully.",
    msgID: Date.now(),
  };
}

export async function deleteTransferAction(
  _prevState: TransferActionState,
  formData: FormData,
): Promise<TransferActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const id = String(formData.get("id") || "");
  if (!id) {
    return { status: "error", message: "Transfer ID is required.", msgID: Date.now() };
  }

  const transfer = await prisma.sectionTransfer.findFirst({
    where: { id, tenantId: schoolId },
    select: { status: true },
  });

  if (!transfer) {
    return { status: "error", message: "Transfer not found.", msgID: Date.now() };
  }

  const deletableStatuses: TransferStatus[] = [
    TransferStatus.PENDING,
    TransferStatus.REJECTED,
    TransferStatus.CANCELLED,
  ];

  if (!deletableStatuses.includes(transfer.status)) {
    return {
      status: "error",
      message: "Only PENDING, REJECTED, or CANCELLED transfers can be deleted.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.sectionTransfer.delete({ where: { id } });
  } catch {
    return { status: "error", message: "Unable to delete transfer.", msgID: Date.now() };
  }

  revalidateLocalizedPath("/school/section-transfers");
  return {
    status: "success",
    message: "Transfer deleted successfully.",
    msgID: Date.now(),
  };
}

