"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const initialState: BillingActionState = { status: "idle" };

export function InvoiceRowActionsMenu({
  invoiceId,
  studentName,
  isPaid,
}: {
  invoiceId: string;
  studentName: string;
  isPaid: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("SchoolEntities.invoices.list.table.actions");
  const deleteT = useTranslations("SchoolEntities.invoices.delete");
  const [pending, startTransition] = useTransition();
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const onView = () => {
    router.push(`/school/invoices/${invoiceId}`);
  };

  const onDownloadEnglish = () => {
    router.push(`/en/school/invoices/${invoiceId}/pdf`);
  };

  const onDownloadMyanmar = () => {
    router.push(`/my/school/invoices/${invoiceId}/pdf`);
  };

  const onDownloadReceiptEnglish = () => {
    router.push(`/en/school/invoices/${invoiceId}/pdf?receipt=1`);
  };

  const onDownloadReceiptMyanmar = () => {
    router.push(`/my/school/invoices/${invoiceId}/pdf?receipt=1`);
  };

  const onDelete = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", invoiceId);
      const state = await deleteInvoice(initialState, formData);

      if (state.status === "success") {
        toast.success(state.message ?? deleteT("messages.deleted"));
        setConfirmOpen(false);
        router.refresh();
        return;
      }

      toast.error(state.message ?? deleteT("messages.deleteFailed"));
    });
  };

  return (
    <>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t("more")}
          >
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem disabled={pending} onSelect={onView}>
            {t("view")}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {t("downloadInvoice")}
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent>
                <DropdownMenuItem
                  disabled={pending}
                  onSelect={onDownloadEnglish}
                >
                  {t("downloadPdfEnglish")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={pending}
                  onSelect={onDownloadMyanmar}
                >
                  {t("downloadPdfMyanmar")}
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          {isPaid ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                {t("downloadReceipt")}
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent>
                  <DropdownMenuItem
                    disabled={pending}
                    onSelect={onDownloadReceiptEnglish}
                  >
                    {t("downloadPdfEnglish")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={pending}
                    onSelect={onDownloadReceiptMyanmar}
                  >
                    {t("downloadPdfMyanmar")}
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          ) : null}
          <DropdownMenuItem
            disabled={pending}
            variant="destructive"
            onSelect={() => {
              setMenuOpen(false);
              setConfirmOpen(true);
            }}
          >
            {deleteT("button")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteT("confirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteT("confirm.description", {
                invoiceId: invoiceId.slice(0, 8),
                studentName,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {deleteT("confirm.cancel")}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={onDelete}
            >
              {pending ? deleteT("loading") : deleteT("confirm.confirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
