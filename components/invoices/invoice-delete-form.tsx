"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  deleteInvoice,
  type BillingActionState,
} from "@/app/(school)/school/invoices/actions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const initialState: BillingActionState = { status: "idle" };

export function InvoiceDeleteForm({
  invoiceId,
  studentName,
  redirectTo,
  size = "sm",
}: {
  invoiceId: string;
  studentName: string;
  redirectTo?: string;
  size?: "sm" | "default";
}) {
  const t = useTranslations("SchoolEntities.invoices.delete");
  const router = useRouter();
  const formId = `invoice-delete-${invoiceId}`;
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    deleteInvoice,
    initialState,
  );
  const lastHandledKeyRef = useRef("");

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.deleted"));
      setTimeout(() => setOpen(false), 0);
      if (redirectTo) {
        router.push(redirectTo);
      } else {
        router.refresh();
      }
      return;
    }

    toast.error(state.message ?? t("messages.deleteFailed"));
  }, [redirectTo, router, state, t]);

  return (
    <>
      <form id={formId} action={formAction}>
        <input type="hidden" name="id" value={invoiceId} />
      </form>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            size={size}
            variant="destructive"
            disabled={pending}
          >
            {t("button")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirm.description", {
                invoiceId: invoiceId.slice(0, 8),
                studentName,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {t("confirm.cancel")}
            </AlertDialogCancel>
            <Button
              type="submit"
              form={formId}
              variant="destructive"
              disabled={pending}
            >
              {pending ? t("loading") : t("confirm.confirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
