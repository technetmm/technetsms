"use server";

import { UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { paginateQuery } from "@/lib/pagination";
import { containsInsensitive } from "@/lib/table-filters";

export type UserTableFilters = {
  q?: string;
  role?: UserRole;
  status?: "verified" | "pending";
  createdFrom?: Date;
  createdTo?: Date;
};

export type UserActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export async function paginateUserAccount({
  page,
  filters,
}: {
  page: number;
  filters?: UserTableFilters;
}) {
  const sessionUser = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  // Determine allowed roles based on current user's role
  const allowedRoles =
    sessionUser.role === UserRole.SUPER_ADMIN
      ? [
          UserRole.SUPER_ADMIN,
          UserRole.SCHOOL_SUPER_ADMIN,
          UserRole.SCHOOL_ADMIN,
          UserRole.TEACHER,
          UserRole.STUDENT,
        ]
      : sessionUser.role === UserRole.SCHOOL_SUPER_ADMIN
        ? [UserRole.SCHOOL_ADMIN, UserRole.TEACHER, UserRole.STUDENT]
        : [UserRole.TEACHER, UserRole.STUDENT];

  const where: Record<string, unknown> = {
    schoolId,
    role: { in: allowedRoles },
  };

  // Apply search filter
  if (filters?.q) {
    where.OR = [
      { name: containsInsensitive(filters.q) },
      { email: containsInsensitive(filters.q) },
    ];
  }

  // Apply role filter
  if (filters?.role) {
    where.role = filters.role;
  }

  // Apply verification status filter
  if (filters?.status === "verified") {
    where.emailVerifiedAt = { not: null };
  } else if (filters?.status === "pending") {
    where.emailVerifiedAt = null;
  }

  // Apply date range filter
  if (filters?.createdFrom || filters?.createdTo) {
    where.createdAt = {
      ...(filters.createdFrom ? { gte: filters.createdFrom } : {}),
      ...(filters.createdTo ? { lte: filters.createdTo } : {}),
    };
  }

  return paginateQuery({
    page,
    count: () => prisma.user.count({ where }),
    query: async ({ skip, take }) => {
      const users = await prisma.user.findMany({
        where: { ...where, NOT: { id: sessionUser.id } },
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          emailVerifiedAt: true,
        },
      });

      // Check if each user is linked to staff or student records
      const userIds = users.map((user) => user.id);
      const [staffRecords, studentRecords] = await Promise.all([
        prisma.staff.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true },
        }),
        prisma.student.findMany({
          where: { userId: { in: userIds } },
          select: { userId: true },
        }),
      ]);

      const linkedUserIds = new Set([
        ...staffRecords.map((s) => s.userId),
        ...studentRecords.map((s) => s.userId),
      ]);

      return users.map((user) => ({
        ...user,
        isLinked: linkedUserIds.has(user.id),
      }));
    },
  });
}
