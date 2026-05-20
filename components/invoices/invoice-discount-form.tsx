"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Currency } from "@/app/generated/prisma/enums";
import {
  updateInvoiceOneTimeDiscount,
  type BillingActionState,
} from "@/app/(school)/school/invoices/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/shared/submit-button";

const initialState: BillingActionState = { status: "idle" };

export function InvoiceDiscountForm({
  invoiceId,
  currency,
  oneTimeDiscount,
}: {
  invoiceId: string;
  currency: Currency;
  oneTimeDiscount: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(
    updateInvoiceOneTimeDiscount,
    initialState,
  );

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? "Invoice discount updated.");
      router.refresh();
    }
    if (state.status === "error") {
      toast.error(state.message ?? "Unable to update invoice discount.");
    }
  }, [router, state]);

  return (
    <form action={formAction} className="grid gap-3 md:grid-cols-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor={`one-time-discount-${invoiceId}`}>
          One-time discount ({currency})
        </Label>
        <Input
          id={`one-time-discount-${invoiceId}`}
          name="oneTimeDiscount"
          type="number"
          min={0}
          step="0.01"
          defaultValue={oneTimeDiscount}
          required
        />
      </div>
      <div className="flex items-end">
        <SubmitButton label="Save Discount" loadingLabel="Saving..." />
      </div>
    </form>
  );
}
