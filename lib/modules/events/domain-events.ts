import { inngest } from "@/lib/inngest/client";

export type DomainEventName =
  | "session.completed"
  | "session.cancelled"
  | "session.rescheduled"
  | "session.replacement.assigned"
  | "session.makeup.created"
  | "attendance.marked"
  | "attendance.corrected"
  | "payroll.generated"
  | "invoice.created"
  | "payment.completed"
  | "analytics.aggregate.requested";

type DomainEventPayload = {
  schoolId: string;
  actorId?: string | null;
  entityId?: string | null;
  idempotencyKey?: string;
  [key: string]: unknown;
};

export async function emitDomainEvent(
  name: DomainEventName,
  data: DomainEventPayload,
) {
  try {
    await inngest.send({
      name,
      data: {
        ...data,
        idempotencyKey:
          data.idempotencyKey ?? `${name}:${data.entityId ?? data.schoolId}`,
      },
    });
  } catch (error) {
    console.error("Domain event delivery failed", {
      name,
      schoolId: data.schoolId,
      entityId: data.entityId,
      error,
    });
  }
}
