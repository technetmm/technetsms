import { prisma } from "@/lib/prisma";
import { TransferService } from "@/lib/modules/transfers/services/transfer.service";

export async function executeScheduledTransfers() {
  const today = new Date();
  
  // Find all approved transfers where effectiveDate is today or earlier
  const pendingTransfers = await prisma.sectionTransfer.findMany({
    where: {
      status: "APPROVED",
      effectiveDate: {
        lte: today,
      },
    },
  });

  const results = [];

  for (const transfer of pendingTransfers) {
    try {
      await TransferService.executeTransfer(transfer.tenantId, transfer.id);
      results.push({ id: transfer.id, status: "SUCCESS" });
    } catch (error) {
      results.push({ id: transfer.id, status: "FAILED", error: String(error) });
    }
  }

  return { executedCount: results.length, results };
}
