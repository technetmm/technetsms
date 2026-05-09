"use server";

import { prisma } from "@/lib/prisma/client";
import { UserRole } from "@/app/generated/prisma/enums";
import { requireRole } from "@/lib/permissions";

export async function getTeacherClassActionRequests() {
  const session = await requireRole([UserRole.TEACHER]);
  const schoolId = session.user.schoolId;
  if (!schoolId) return [];

  return prisma.classActionRequest.findMany({
    where: {
      schoolId,
      requestedByUserId: session.user.id,
    },
    include: {
      requestedBy: true,
      reviewedBy: {
        select: { name: true },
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
