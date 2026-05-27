"use server";

import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import {
  approveClassActionRequest,
  rejectClassActionRequest,
} from "@/lib/class-action-request";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { ClassActionStatus } from "@/app/generated/prisma/enums";
import { paginateQuery } from "@/lib/pagination";

export async function getPendingClassActionRequests() {
  const schoolId = await requireTenant();
  return prisma.classActionRequest.findMany({
    where: {
      schoolId,
      status: ClassActionStatus.PENDING,
    },
    include: {
      requestedBy: {
        select: { id: true, name: true, image: true },
      },
      timetable: {
        include: {
          section: { include: { class: true } },
          staff: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getProcessedClassActionRequests() {
  const schoolId = await requireTenant();
  return prisma.classActionRequest.findMany({
    where: {
      schoolId,
      status: { not: ClassActionStatus.PENDING },
    },
    include: {
      requestedBy: {
        select: { id: true, name: true, image: true },
      },
      reviewedBy: {
        select: { id: true, name: true },
      },
      timetable: {
        include: {
          section: { include: { class: true } },
          staff: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { reviewedAt: "desc" },
    take: 50,
  });
}

export async function getPaginatedPendingClassActionRequests({
  page,
}: {
  page: number;
}) {
  const schoolId = await requireTenant();
  const where = {
    schoolId,
    status: ClassActionStatus.PENDING,
  };

  return paginateQuery({
    page,
    count: () => prisma.classActionRequest.count({ where }),
    query: ({ skip, take }) =>
      prisma.classActionRequest.findMany({
        where,
        include: {
          requestedBy: {
            select: { id: true, name: true, image: true },
          },
          timetable: {
            include: {
              section: { include: { class: true } },
              staff: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take,
      }),
  });
}

export async function getPaginatedProcessedClassActionRequests({
  page,
}: {
  page: number;
}) {
  const schoolId = await requireTenant();
  const where = {
    schoolId,
    status: { not: ClassActionStatus.PENDING } as const,
  };

  return paginateQuery({
    page,
    count: () => prisma.classActionRequest.count({ where }),
    query: ({ skip, take }) =>
      prisma.classActionRequest.findMany({
        where,
        include: {
          requestedBy: {
            select: { id: true, name: true, image: true },
          },
          reviewedBy: {
            select: { id: true, name: true },
          },
          timetable: {
            include: {
              section: { include: { class: true } },
              staff: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { reviewedAt: "desc" },
        skip,
        take,
      }),
  });
}

export async function approveRequestAction(requestId: string, remark?: string) {
  const user = await requireSchoolAdminAccess();
  try {
    await approveClassActionRequest(prisma, {
      requestId,
      reviewedByUserId: user.id,
      remark,
    });

    revalidateLocalizedPath("/school/class-action-requests");
    revalidateLocalizedPath("/teacher/requests");
    revalidateLocalizedPath("/school/timetable");
    revalidateLocalizedPath("/teacher/timetable");

    return { status: "success", message: "Request approved successfully." };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Failed to approve request.",
    };
  }
}

export async function rejectRequestAction(requestId: string, remark?: string) {
  const user = await requireSchoolAdminAccess();
  try {
    await rejectClassActionRequest(prisma, {
      requestId,
      reviewedByUserId: user.id,
      remark,
    });

    revalidateLocalizedPath("/school/class-action-requests");
    revalidateLocalizedPath("/teacher/requests");

    return { status: "success", message: "Request rejected successfully." };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof Error ? error.message : "Failed to reject request.",
    };
  }
}
