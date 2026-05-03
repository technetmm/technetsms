-- Make invoice enrollment optional for student-based invoicing
ALTER TABLE "Invoice"
  ALTER COLUMN "enrollmentId" DROP NOT NULL;

-- Drop previous enrollment-scoped uniqueness
DROP INDEX IF EXISTS "Invoice_enrollmentId_billingYear_billingMonth_key";

-- Fill missing billing period using dueDate when possible
UPDATE "Invoice"
SET
  "billingYear" = EXTRACT(YEAR FROM "dueDate")::int,
  "billingMonth" = EXTRACT(MONTH FROM "dueDate")::int
WHERE "billingYear" IS NULL OR "billingMonth" IS NULL;

-- Merge duplicate invoices by student-month-type and keep the oldest as canonical
DO $$
DECLARE
  grp RECORD;
  canonical_id TEXT;
  duplicate_ids TEXT[];
  paid_total NUMERIC;
  final_total NUMERIC;
  computed_status "PaymentStatus";
BEGIN
  FOR grp IN
    SELECT
      "schoolId",
      "studentId",
      "invoiceType",
      "billingYear",
      "billingMonth",
      ARRAY_AGG("id" ORDER BY "createdAt" ASC, "id" ASC) AS ids
    FROM "Invoice"
    GROUP BY
      "schoolId",
      "studentId",
      "invoiceType",
      "billingYear",
      "billingMonth"
    HAVING COUNT(*) > 1
  LOOP
    canonical_id := grp.ids[1];
    duplicate_ids := grp.ids[2:array_length(grp.ids, 1)];

    IF duplicate_ids IS NULL OR array_length(duplicate_ids, 1) IS NULL THEN
      CONTINUE;
    END IF;

    -- Move payments to canonical invoice
    UPDATE "Payment"
    SET "invoiceId" = canonical_id
    WHERE "invoiceId" = ANY(duplicate_ids);

    -- Recompute paidAmount/status from payment-refund ledger
    SELECT
      COALESCE(SUM(p."amount"), 0) - COALESCE(SUM(r."amount"), 0)
    INTO paid_total
    FROM "Payment" p
    LEFT JOIN "Refund" r ON r."paymentId" = p."id"
    WHERE p."invoiceId" = canonical_id;

    SELECT "finalAmount" INTO final_total FROM "Invoice" WHERE "id" = canonical_id;

    IF paid_total <= 0 THEN
      computed_status := 'UNPAID';
    ELSIF paid_total >= final_total THEN
      computed_status := 'PAID';
    ELSE
      computed_status := 'PARTIAL';
    END IF;

    UPDATE "Invoice"
    SET
      "paidAmount" = paid_total,
      "status" = computed_status,
      "updatedAt" = NOW()
    WHERE "id" = canonical_id;

    -- Remove duplicates after payment links are moved
    DELETE FROM "Invoice" WHERE "id" = ANY(duplicate_ids);
  END LOOP;
END $$;

-- Add new student-month scoped uniqueness
CREATE UNIQUE INDEX "Invoice_schoolId_studentId_invoiceType_billingYear_billingMonth_key"
ON "Invoice" ("schoolId", "studentId", "invoiceType", "billingYear", "billingMonth");
