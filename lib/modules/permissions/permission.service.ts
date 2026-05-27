import { forbidden, unauthorized } from "next/navigation";
import { getServerAuth } from "@/auth";
import { UserRole } from "@/app/generated/prisma/enums";

export type PermissionName =
  | "sessions.manage"
  | "sessions.complete"
  | "attendance.mark"
  | "attendance.override"
  | "payroll.generate"
  | "payroll.adjust"
  | "billing.manage"
  | "billing.refund"
  | "reporting.view"
  | "rbac.manage";

const ADMIN_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.SCHOOL_SUPER_ADMIN,
  UserRole.SCHOOL_ADMIN,
]);

const TEACHER_PERMISSIONS = new Set<PermissionName>([
  "attendance.mark",
  "sessions.complete",
  "reporting.view",
]);

export async function requirePermission(permission: PermissionName) {
  const session = await getServerAuth();
  if (!session?.user?.id) unauthorized();

  const role = session.user.role as UserRole;
  if (ADMIN_ROLES.has(role)) {
    if (!session.user.schoolId && role !== UserRole.SUPER_ADMIN) forbidden();
    return {
      userId: session.user.id,
      schoolId: session.user.schoolId,
      role,
    };
  }

  if (role === UserRole.TEACHER && TEACHER_PERMISSIONS.has(permission)) {
    if (!session.user.schoolId) forbidden();
    return {
      userId: session.user.id,
      schoolId: session.user.schoolId,
      role,
    };
  }

  forbidden();
}
