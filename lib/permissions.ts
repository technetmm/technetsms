import type { Session } from "next-auth";
import { getServerAuth } from "@/auth";
import { UserRole } from "@/app/generated/prisma/enums";
import { forbidden, unauthorized } from "next/navigation";

export async function requireUser(): Promise<Session> {
  const session = await getServerAuth();
  if (!session?.user) {
    unauthorized();
  }
  return session as Session;
}

export async function requireRole(roles: UserRole[]): Promise<Session> {
  const session = await requireUser();
  if (!roles.includes(session.user.role as UserRole)) {
    forbidden();
  }
  return session;
}

export async function requireSuperAdmin(): Promise<Session> {
  return requireRole([UserRole.SUPER_ADMIN]);
}

export async function requireSchoolAdmin(): Promise<Session> {
  return requireRole([
    UserRole.SCHOOL_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.SUPER_ADMIN,
  ]);
}
