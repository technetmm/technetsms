"use server";

import { UserRole } from "@/app/generated/prisma/enums";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { getServerAuth } from "@/auth";
import { logAction } from "@/lib/audit-log";
import { paginateQuery } from "@/lib/pagination";
import { containsInsensitive } from "@/lib/table-filters";
import { z } from "zod";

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

const setUserAccountStatusSchema = z.object({
  targetUserId: z.string().min(1, "User is required."),
  nextIsActive: z.enum(["true", "false"]).transform((value) => value === "true"),
});

function canManageAccountStatus({
  actorRole,
  actorSchoolId,
  targetRole,
  targetSchoolId,
}: {
  actorRole: UserRole;
  actorSchoolId: string | null | undefined;
  targetRole: UserRole;
  targetSchoolId: string | null | undefined;
}) {
  return (
    actorRole === UserRole.SCHOOL_SUPER_ADMIN &&
    Boolean(actorSchoolId) &&
    actorSchoolId === targetSchoolId &&
    (targetRole === UserRole.SCHOOL_ADMIN ||
      targetRole === UserRole.TEACHER ||
      targetRole === UserRole.STUDENT)
  );
}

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
          isActive: true,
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

export async function setUserAccountStatus(
  _prevState: UserActionState,
  formData: FormData,
): Promise<UserActionState> {
  const session = await getServerAuth();
  if (!session?.user?.id || !session.user.schoolId) {
    return { status: "error", message: "Unauthorized.", msgID: Date.now() };
  }

  if (session.user.role !== UserRole.SCHOOL_SUPER_ADMIN) {
    return { status: "error", message: "Unauthorized.", msgID: Date.now() };
  }

  const parsed = setUserAccountStatusSchema.safeParse({
    targetUserId: formData.get("targetUserId"),
    nextIsActive: formData.get("nextIsActive"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  if (parsed.data.targetUserId === session.user.id) {
    return {
      status: "error",
      message: "You cannot change your own account status.",
      msgID: Date.now(),
    };
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: parsed.data.targetUserId },
    select: {
      id: true,
      role: true,
      schoolId: true,
      isActive: true,
    },
  });

  if (!targetUser) {
    return {
      status: "error",
      message: "User not found.",
      msgID: Date.now(),
    };
  }

  const allowed = canManageAccountStatus({
    actorRole: session.user.role,
    actorSchoolId: session.user.schoolId,
    targetRole: targetUser.role,
    targetSchoolId: targetUser.schoolId,
  });

  if (!allowed) {
    return {
      status: "error",
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  if (targetUser.isActive === parsed.data.nextIsActive) {
    return {
      status: "success",
      message: parsed.data.nextIsActive
        ? "Account is already enabled."
        : "Account is already disabled.",
      msgID: Date.now(),
    };
  }

  await prisma.user.update({
    where: { id: targetUser.id },
    data: {
      isActive: parsed.data.nextIsActive,
      ...(parsed.data.nextIsActive
        ? {}
        : {
            activeSessionId: null,
            activeSessionExpiresAt: null,
            activeSessionUserAgent: null,
            activeSessionIp: null,
          }),
    },
  });

  await logAction({
    action: "UPDATE",
    entity: "User",
    entityId: targetUser.id,
    schoolId: session.user.schoolId,
    userId: session.user.id,
    metadata: {
      field: "isActive",
      operation: parsed.data.nextIsActive
        ? "enable_account_by_school_super_admin"
        : "disable_account_by_school_super_admin",
      actorRole: session.user.role,
      targetRole: targetUser.role,
      nextIsActive: parsed.data.nextIsActive,
    },
  });

  revalidateLocalizedPath("/school/accounts");

  return {
    status: "success",
    message: parsed.data.nextIsActive
      ? "Account enabled successfully."
      : "Account disabled successfully.",
    msgID: Date.now(),
  };
}
