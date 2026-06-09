"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import {
  approveTransferAction,
  type TransferActionState,
} from "@/app/[locale]/(school)/school/section-transfers/actions";
import { SubmitButton } from "@/components/shared/submit-button";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const initialState: TransferActionState = { status: "idle" };

export function ApproveTransferDialog({ id }: { id: string }) {
  const t = useTranslations("SchoolEntities.transfers.details.actions");
  const commonT = useTranslations("Common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(approveTransferAction, initialState);

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOpen(false);
      router.refresh();
    }
    if (state.status === "error") {
      toast.error(state.message);
    }
  }, [router, state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Check className="mr-2 h-4 w-4" /> {t("approve")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("approve")}</DialogTitle>
          <DialogDescription>
            Approve this transfer request. The student will be transferred automatically
            by the background job on the effective date.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <div className="space-y-2">
            <Label htmlFor="notes">{t("notesLabel")}</Label>
            <Textarea id="notes" name="notes" rows={3} />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              {commonT("cancel")}
            </Button>
            <SubmitButton
              label={t("approve")}
              loadingLabel={t("approving")}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
