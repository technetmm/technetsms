"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  generateMissingMonthlyInvoices,
  type BillingActionState,
} from "@/app/(school)/school/invoices/actions";
import { useTranslations } from "next-intl";
import { Progress } from "@/components/ui/progress";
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

export function InvoiceGenerateForm() {
  const t = useTranslations("SchoolEntities.invoices.generate");
  const router = useRouter();
  const formId = "invoice-generate-monthly-form";
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(
    generateMissingMonthlyInvoices,
    initialState,
  );
  const lastHandledKeyRef = useRef<string>("");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!pending) return;
    setTimeout(() => setProgress(10), 0);
    const id = setInterval(() => {
      setProgress((prev) => Math.min(90, prev + Math.random() * 12));
    }, 250);
    return () => clearInterval(id);
  }, [pending]);

  useEffect(() => {
    if (pending) {
      lastHandledKeyRef.current = "";
      return;
    }
    if (progress > 0) {
      setTimeout(() => setProgress(100), 0);
      const timeoutId = setTimeout(() => setProgress(0), 350);
      return () => clearTimeout(timeoutId);
    }
  }, [pending, progress]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.generated"));
      setTimeout(() => setOpen(false), 0);
      router.refresh();
    }

    if (state.status === "error") {
      toast.error(state.message ?? t("messages.generateFailed"));
    }
  }, [router, state, t]);

  return (
    <>
      <form id={formId} action={formAction} />
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogTrigger asChild>
          <Button type="button" disabled={pending}>
            {t("button")}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("button")}</AlertDialogTitle>
            <AlertDialogDescription>
              Generate monthly invoices for all active monthly enrollments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {progress > 0 ? (
            <div className="space-y-2">
              <Progress value={progress} className="h-2" />
              <p className="text-xs text-muted-foreground">
                {Math.round(progress)}%
              </p>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button type="submit" form={formId} disabled={pending}>
              {pending ? t("loading") : t("button")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
