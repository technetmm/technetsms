import type { PrismaClient } from "@/app/generated/prisma/client";
import { ClassActionStatus, ClassActionType, UserRole } from "@/app/generated/prisma/enums";
import { cancelTimetableClassOccurrence, undoTimetableClassCancellation } from "./class-cancel";
import {
  createReplacementClass,
  deleteReplacementClass,
  updateReplacementClass,
} from "./replacement-class";
import { createNotification } from "@/lib/notifications/notifications";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";

export async function createClassActionRequest(
  db: PrismaClient,
  input: {
    schoolId: string;
    timetableId: string;
    type: ClassActionType;
    requestedByUserId: string;
    reason?: string;
    cancelDate?: Date;
    originalDate?: Date;
    replacementDate?: Date;
    startTime?: string;
    endTime?: string;
    room?: string;
    replacementClassId?: string;
  }
) {
  // Check for existing pending request of the same type and details
  const existing = await db.classActionRequest.findFirst({
    where: {
      schoolId: input.schoolId,
      timetableId: input.timetableId,
      type: input.type,
      status: ClassActionStatus.PENDING,
      cancelDate: input.cancelDate,
      originalDate: input.originalDate,
      replacementDate: input.replacementDate,
      replacementClassId: input.replacementClassId,
    },
  });

  if (existing) {
    throw new Error("A pending request for this action already exists.");
  }

  const request = await db.classActionRequest.create({
    data: {
      schoolId: input.schoolId,
      timetableId: input.timetableId,
      type: input.type,
      status: ClassActionStatus.PENDING,
      requestedByUserId: input.requestedByUserId,
      reason: input.reason,
      cancelDate: input.cancelDate,
      originalDate: input.originalDate,
      replacementDate: input.replacementDate,
      startTime: input.startTime,
      endTime: input.endTime,
      room: input.room,
      replacementClassId: input.replacementClassId,
    },
    include: {
      timetable: {
        include: {
          section: {
            include: { class: true }
          },
          staff: true,
        }
      },
      requestedBy: true,
    }
  });

  // Notify School Admins
  const admins = await db.user.findMany({
    where: {
      schoolId: input.schoolId,
      role: { in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN] },
    },
    select: { id: true },
  });

  const typeLabel =
    input.type === ClassActionType.CANCEL
      ? "cancellation"
      : input.type === ClassActionType.UPDATE_REPLACEMENT
        ? "replacement class update"
        : "replacement class";
  const sectionLabel = `${request.timetable.section.name} (${request.timetable.section.class.name})`;
  const title = `New ${typeLabel} request`;
  const message = `Teacher ${request.requestedBy.name} requested a ${typeLabel} for ${sectionLabel}.`;

  for (const admin of admins) {
    await createNotification(db, {
      userId: admin.id,
      type: "class_action_request.created",
      title,
      message,
      sourceKey: `class-action-request-created:${request.id}:${admin.id}:${Date.now()}`,
      metadata: {
        requestId: request.id,
        type: request.type,
        timetableId: request.timetableId,
        requestedByUserId: request.requestedByUserId,
      },
    });
  }

  // Send push notifications to admins
  try {
    const subscriptions = await db.pushSubscription.findMany({
      where: { userId: { in: admins.map(a => a.id) } },
    });

    if (subscriptions.length > 0) {
      await deliverPushPayloadToSubscriptions(db, {
        subscriptions,
        payload: {
          title,
          body: message,
          url: "/school/class-action-requests",
          tag: `class-request-${request.id}`,
          type: "class-action-request-created",
          metadata: { requestId: request.id },
        },
      });
    }
  } catch (error) {
    console.error("Failed to send admin push notifications for class request", error);
  }

  return request;
}

export async function approveClassActionRequest(
  db: PrismaClient,
  input: {
    requestId: string;
    reviewedByUserId: string;
    remark?: string;
  }
) {
  const request = await db.classActionRequest.findUnique({
    where: { id: input.requestId },
    include: {
      timetable: {
        include: {
          section: { include: { class: true } },
          staff: true,
        }
      }
    }
  });

  if (!request) throw new Error("Request not found.");
  if (request.status !== ClassActionStatus.PENDING) throw new Error("Request is already processed.");

  const result = await db.$transaction(async (tx) => {
    // 1. Execute the actual action
    switch (request.type) {
      case ClassActionType.CANCEL:
        if (!request.cancelDate) throw new Error("Cancel date is required.");
        await cancelTimetableClassOccurrence(tx as any, {
          schoolId: request.schoolId,
          timetableId: request.timetableId,
          cancelDate: request.cancelDate.toISOString().slice(0, 10),
          reason: request.reason || undefined,
          cancelledByUserId: request.requestedByUserId,
          role: UserRole.TEACHER, // We act on behalf of the teacher
        });
        break;

      case ClassActionType.REPLACEMENT:
        if (!request.originalDate || !request.replacementDate || !request.startTime || !request.endTime) {
          throw new Error("Replacement details are missing.");
        }
        await createReplacementClass(tx as any, {
          schoolId: request.schoolId,
          timetableId: request.timetableId,
          originalDate: request.originalDate.toISOString().slice(0, 10),
          replacementDate: request.replacementDate.toISOString().slice(0, 10),
          startTime: request.startTime,
          endTime: request.endTime,
          room: request.room || undefined,
          remark: request.reason || undefined,
          createdByUserId: request.requestedByUserId,
          role: UserRole.TEACHER,
        });
        break;

      case ClassActionType.UPDATE_REPLACEMENT:
        if (!request.replacementClassId) {
          throw new Error("Replacement class ID is required.");
        }
        if (!request.originalDate || !request.replacementDate || !request.startTime || !request.endTime) {
          throw new Error("Replacement details are missing.");
        }
        await updateReplacementClass(tx as any, {
          schoolId: request.schoolId,
          replacementClassId: request.replacementClassId,
          timetableId: request.timetableId,
          originalDate: request.originalDate.toISOString().slice(0, 10),
          replacementDate: request.replacementDate.toISOString().slice(0, 10),
          startTime: request.startTime,
          endTime: request.endTime,
          room: request.room || undefined,
          remark: request.reason || undefined,
          actorUserId: request.requestedByUserId,
          role: UserRole.TEACHER,
        });
        break;

      case ClassActionType.UNDO_CANCEL:
        if (!request.cancelDate) throw new Error("Cancel date is required.");
        await undoTimetableClassCancellation(tx as any, {
          schoolId: request.schoolId,
          timetableId: request.timetableId,
          cancelDate: request.cancelDate.toISOString().slice(0, 10),
          cancelledByUserId: request.requestedByUserId,
          role: UserRole.TEACHER,
        });
        break;

      case ClassActionType.DELETE_REPLACEMENT:
        if (!request.replacementClassId) throw new Error("Replacement class ID is required.");
        await deleteReplacementClass(tx as any, {
          schoolId: request.schoolId,
          replacementClassId: request.replacementClassId,
          actorUserId: request.requestedByUserId,
          role: UserRole.TEACHER,
        });
        break;
    }

    // 2. Update request status
    return tx.classActionRequest.update({
      where: { id: request.id },
      data: {
        status: ClassActionStatus.APPROVED,
        reviewedByUserId: input.reviewedByUserId,
        reviewRemark: input.remark,
        reviewedAt: new Date(),
      }
    });
  }, { timeout: 20000 });

  // Notify Teacher
  const title = "Request Approved";
  const typeLabel =
    request.type === ClassActionType.CANCEL
      ? "cancellation"
      : request.type === ClassActionType.UPDATE_REPLACEMENT
        ? "replacement class update"
        : "replacement class";
  const message = `Your request for ${typeLabel} has been approved.`;

  await createNotification(db, {
    userId: request.requestedByUserId,
    type: "class_action_request.approved",
    title,
    message,
    sourceKey: `class-action-request-approved:${request.id}:${Date.now()}`,
    metadata: {
      requestId: request.id,
      status: ClassActionStatus.APPROVED,
    },
  });

  try {
    const subscriptions = await db.pushSubscription.findMany({
      where: { userId: request.requestedByUserId },
    });
    if (subscriptions.length > 0) {
      await deliverPushPayloadToSubscriptions(db, {
        subscriptions,
        payload: {
          title,
          body: message,
          url: "/teacher/requests",
          tag: `class-request-${request.id}`,
          type: "class-action-request-approved",
          metadata: { requestId: request.id },
        },
      });
    }
  } catch (error) {
    console.error("Failed to send teacher push notifications for approval", error);
  }

  return result;
}

export async function rejectClassActionRequest(
  db: PrismaClient,
  input: {
    requestId: string;
    reviewedByUserId: string;
    remark?: string;
  }
) {
  const request = await db.classActionRequest.findUnique({
    where: { id: input.requestId },
  });

  if (!request) throw new Error("Request not found.");
  if (request.status !== ClassActionStatus.PENDING) throw new Error("Request is already processed.");

  const result = await db.classActionRequest.update({
    where: { id: request.id },
    data: {
      status: ClassActionStatus.REJECTED,
      reviewedByUserId: input.reviewedByUserId,
      reviewRemark: input.remark,
      reviewedAt: new Date(),
    }
  });

  // Notify Teacher
  const title = "Request Rejected";
  const message = `Your request has been rejected. ${input.remark ? `Remark: ${input.remark}` : ""}`;

  await createNotification(db, {
    userId: request.requestedByUserId,
    type: "class_action_request.rejected",
    title,
    message,
    sourceKey: `class-action-request-rejected:${request.id}:${Date.now()}`,
    metadata: {
      requestId: request.id,
      status: ClassActionStatus.REJECTED,
    },
  });

  try {
    const subscriptions = await db.pushSubscription.findMany({
      where: { userId: request.requestedByUserId },
    });
    if (subscriptions.length > 0) {
      await deliverPushPayloadToSubscriptions(db, {
        subscriptions,
        payload: {
          title,
          body: message,
          url: "/teacher/requests",
          tag: `class-request-${request.id}`,
          type: "class-action-request-rejected",
          metadata: { requestId: request.id },
        },
      });
    }
  } catch (error) {
    console.error("Failed to send teacher push notifications for rejection", error);
  }

  return result;
}
