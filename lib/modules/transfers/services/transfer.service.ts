import { prisma } from "@/lib/prisma";
import { TransferStatus } from "@/app/generated/prisma/enums";
import type { CreateTransferInput, ApproveTransferInput, RejectTransferInput, BulkTransferInput } from "../transfer.validation";

export class TransferService {
  /**
   * Create a new section transfer request
   */
  static async createTransferRequest(
    tenantId: string,
    data: CreateTransferInput,
    createdById: string
  ) {
    // 1. Validate student and sections belong to the tenant
    const student = await prisma.student.findFirst({
      where: { id: data.studentId, schoolId: tenantId },
    });
    if (!student) throw new Error("Student not found or doesn't belong to this tenant");

    const fromSection = await prisma.section.findFirst({
      where: { id: data.fromSectionId, schoolId: tenantId },
      include: { class: true },
    });
    if (!fromSection) throw new Error("Source section not found");

    const toSection = await prisma.section.findFirst({
      where: { id: data.toSectionId, schoolId: tenantId },
      include: { class: true },
    });
    if (!toSection) throw new Error("Target section not found");

    // 2. Validate capacity
    const currentEnrollments = await prisma.enrollment.count({
      where: { sectionId: toSection.id, status: "ACTIVE" },
    });
    if (currentEnrollments >= toSection.capacity) {
      throw new Error("Target section is at full capacity");
    }

    // 3. Create Transfer
    return prisma.sectionTransfer.create({
      data: {
        tenantId,
        studentId: data.studentId,
        fromSectionId: data.fromSectionId,
        toSectionId: data.toSectionId,
        transferType: data.transferType,
        effectiveDate: data.effectiveDate,
        reason: data.reason,
        notes: data.notes,
        status: TransferStatus.PENDING,
        createdById,
      },
    });
  }

  /**
   * Create a bulk transfer request
   */
  static async createBulkTransferRequest(
    tenantId: string,
    data: BulkTransferInput,
    createdById: string
  ) {
    const toSection = await prisma.section.findFirst({
      where: { id: data.toSectionId, schoolId: tenantId },
    });
    if (!toSection) throw new Error("Target section not found");

    const currentEnrollments = await prisma.enrollment.count({
      where: { sectionId: toSection.id, status: "ACTIVE" },
    });
    
    if (currentEnrollments + data.studentIds.length > toSection.capacity) {
      throw new Error("Target section does not have enough capacity for this bulk transfer");
    }

    // Create a transfer request for each student
    const transfers = await prisma.$transaction(
      data.studentIds.map((studentId) =>
        prisma.sectionTransfer.create({
          data: {
            tenantId,
            studentId,
            fromSectionId: data.fromSectionId,
            toSectionId: data.toSectionId,
            transferType: data.transferType,
            effectiveDate: data.effectiveDate,
            reason: data.reason,
            notes: data.notes,
            status: TransferStatus.PENDING,
            createdById,
          },
        })
      )
    );

    return transfers;
  }

  /**
   * Approve a transfer request.
   * If the effectiveDate is today or earlier, the transfer is executed immediately.
   */
  static async approveTransfer(
    tenantId: string,
    transferId: string,
    approvedById: string,
    data?: ApproveTransferInput
  ) {
    const transfer = await prisma.sectionTransfer.findFirst({
      where: { id: transferId, tenantId },
    });

    if (!transfer) throw new Error("Transfer request not found");
    if (transfer.status !== TransferStatus.PENDING) {
      throw new Error("Only PENDING transfers can be approved");
    }

    await prisma.sectionTransfer.update({
      where: { id: transferId },
      data: {
        status: TransferStatus.APPROVED,
        approvedById,
        notes: data?.notes ? `${transfer.notes || ""}\nApproval Notes: ${data.notes}` : transfer.notes,
      },
    });

    // If the effective date is today or in the past, execute immediately
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const effectiveDate = new Date(transfer.effectiveDate);
    effectiveDate.setHours(0, 0, 0, 0);

    if (effectiveDate <= today) {
      await TransferService.executeTransfer(tenantId, transferId);
    }

    return prisma.sectionTransfer.findFirst({ where: { id: transferId, tenantId } });
  }

  /**
   * Reject a transfer request
   */
  static async rejectTransfer(
    tenantId: string,
    transferId: string,
    data: RejectTransferInput
  ) {
    const transfer = await prisma.sectionTransfer.findFirst({
      where: { id: transferId, tenantId },
    });

    if (!transfer) throw new Error("Transfer request not found");
    if (transfer.status !== TransferStatus.PENDING) {
      throw new Error("Only PENDING transfers can be rejected");
    }

    return prisma.sectionTransfer.update({
      where: { id: transferId },
      data: {
        status: TransferStatus.REJECTED,
        reason: data.reason,
      },
    });
  }

  /**
   * Execute a transfer (This should be called by the background job or on effective date)
   */
  static async executeTransfer(tenantId: string, transferId: string) {
    const transfer = await prisma.sectionTransfer.findFirst({
      where: { id: transferId, tenantId },
      include: {
        fromSection: { include: { class: true } },
        toSection: { include: { class: true } },
      },
    });

    if (!transfer) throw new Error("Transfer not found");
    if (transfer.status !== TransferStatus.APPROVED) {
      throw new Error("Transfer must be APPROVED to be executed");
    }

    // Wrap execution in a transaction
    await prisma.$transaction(async (tx) => {
      // 1. Close the old enrollment
      const oldEnrollment = await tx.enrollment.findUnique({
        where: {
          studentId_sectionId: {
            studentId: transfer.studentId,
            sectionId: transfer.fromSectionId,
          },
        },
      });

      if (oldEnrollment) {
        // 1a. Delete future attendance records under the old enrollment
        // (records for sessions on or after the effectiveDate are no longer relevant
        // because the student will be in the new section from that date onwards)
        const effectiveDateStart = new Date(transfer.effectiveDate);
        effectiveDateStart.setHours(0, 0, 0, 0);

        await tx.attendance.deleteMany({
          where: {
            enrollmentId: oldEnrollment.id,
            date: { gte: effectiveDateStart },
          },
        });

        // 1b. Mark the old enrollment as transferred
        await tx.enrollment.update({
          where: { id: oldEnrollment.id },
          data: { status: "TRANSFERRED" },
        });
      }

      // 2. Create or activate the new enrollment
      await tx.enrollment.upsert({
        where: {
          studentId_sectionId: {
            studentId: transfer.studentId,
            sectionId: transfer.toSectionId,
          },
        },
        update: {
          status: "ACTIVE",
          enrolledAt: transfer.effectiveDate,
        },
        create: {
          schoolId: tenantId,
          studentId: transfer.studentId,
          sectionId: transfer.toSectionId,
          status: "ACTIVE",
          enrolledAt: transfer.effectiveDate,
          billingType: oldEnrollment?.billingType ?? "ONE_TIME",
        },
      });

      // 3. Update the transfer status to COMPLETED
      await tx.sectionTransfer.update({
        where: { id: transferId },
        data: {
          status: TransferStatus.COMPLETED,
          completedAt: new Date(),
        },
      });

      // 4. Billing adjustments can be handled separately if needed.
    });

    return transfer;
  }
}
