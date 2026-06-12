import { z } from "zod";
import { TransferType } from "@/app/generated/prisma/enums";

export const createTransferSchema = z.object({
  studentId: z.string().min(1, "Student is required"),
  fromSectionId: z.string().min(1, "Current section is required"),
  toSectionId: z.string().min(1, "Target section is required"),
  transferType: z.nativeEnum(TransferType).default(TransferType.STUDENT),
  effectiveDate: z.string().or(z.date()).transform((val) => new Date(val)),
  reason: z.string().nullish(),
  notes: z.string().nullish(),
});

export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const approveTransferSchema = z.object({
  notes: z.string().nullish(),
});

export type ApproveTransferInput = z.infer<typeof approveTransferSchema>;

export const rejectTransferSchema = z.object({
  reason: z.string().min(1, "Reason is required for rejection"),
});

export type RejectTransferInput = z.infer<typeof rejectTransferSchema>;

export const bulkTransferSchema = z.object({
  studentIds: z.array(z.string()).min(1, "At least one student is required"),
  fromSectionId: z.string().min(1, "Current section is required"),
  toSectionId: z.string().min(1, "Target section is required"),
  transferType: z.enum([TransferType.BULK, TransferType.PROMOTION, TransferType.MERGE, TransferType.SPLIT]),
  effectiveDate: z.string().or(z.date()).transform((val) => new Date(val)),
  reason: z.string().nullish(),
  notes: z.string().nullish(),
});

export type BulkTransferInput = z.infer<typeof bulkTransferSchema>;
