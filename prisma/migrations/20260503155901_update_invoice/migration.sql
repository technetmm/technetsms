-- DropForeignKey
ALTER TABLE "Invoice" DROP CONSTRAINT "Invoice_enrollmentId_fkey";

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "Invoice_schoolId_studentId_invoiceType_billingYear_billingMonth" RENAME TO "Invoice_schoolId_studentId_invoiceType_billingYear_billingM_key";
