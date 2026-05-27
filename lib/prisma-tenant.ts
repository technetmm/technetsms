import type { Session } from "next-auth";
import { UserRole } from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";

const schoolScopedModels = new Set([
  "tenant",
  "branch",
  "subscription",
  "staff",
  "student",
  "subject",
  "course",
  "class",
  "section",
  "enrollment",
  "attendance",
  "staffattendance",
  "classsession",
  "attendancecorrection",
  "payment",
  "invoice",
  "refund",
  "payroll",
  "payrollrun",
  "payrollsnapshot",
  "payrolladjustment",
  "role",
  "userroleassignment",
  "auditlog",
  "classactionrequest",
  "timetable",
  "timetablecancellation",
  "replacementclass",
]);

function mergeWhereWithSchool(
  where: Record<string, unknown> | undefined,
  schoolId: string,
): Record<string, unknown> {
  if (!where) return { schoolId };
  if ("schoolId" in where) return where as Record<string, unknown>;
  return { ...where, schoolId };
}

export function getPrismaClient(session: Session | null): PrismaClient {
  const role = session?.user?.role as UserRole | undefined;
  const schoolId =
    (session?.user?.schoolId as string | null | undefined) ?? null;
  const isSuperAdmin = role === UserRole.SUPER_ADMIN;

  if (isSuperAdmin) {
    return prisma;
  }

  if (!session || !session.user) {
    throw new Error("Authentication required to resolve Prisma client.");
  }

  if (!schoolId) {
    throw new Error("School context is required for non-super-admin users.");
  }

  return prisma.$extends({
    query: {
      $allModels: {
        async findMany({ model, args, query }) {
          if (!schoolScopedModels.has(String(model).toLowerCase())) {
            return query(args);
          }
          return query({
            ...args,
            where: mergeWhereWithSchool(
              (args as Record<string, unknown> | undefined)?.where as
                | Record<string, unknown>
                | undefined,
              schoolId,
            ),
          });
        },
        async findFirst({ model, args, query }) {
          if (!schoolScopedModels.has(String(model).toLowerCase())) {
            return query(args);
          }
          return query({
            ...args,
            where: mergeWhereWithSchool(
              (args as Record<string, unknown> | undefined)?.where as
                | Record<string, unknown>
                | undefined,
              schoolId,
            ),
          });
        },
        async count({ model, args, query }) {
          if (!schoolScopedModels.has(String(model).toLowerCase())) {
            return query(args);
          }
          return query({
            ...args,
            where: mergeWhereWithSchool(
              (args as Record<string, unknown> | undefined)?.where as
                | Record<string, unknown>
                | undefined,
              schoolId,
            ),
          });
        },
      },
    },
  }) as unknown as PrismaClient;
}
