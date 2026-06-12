"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  deleteTransferAction,
  type TransferActionState,
} from "@/app/[locale]/(school)/school/section-transfers/actions";
import { SubmitButton } from "@/components/shared/submit-button";
import { Button } from "@/components/ui/button";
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

export function DeleteTransferDialog({
  id,
  redirectOnSuccess = false,
}: {
  id: string;
  /** If true, navigate back to the list after deletion. */
  redirectOnSuccess?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(
    deleteTransferAction,
    initialState,
  );

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message);
      setTimeout(() => setOpen(false), 0);
      if (redirectOnSuccess) {
        router.push("/school/section-transfers");
      } else {
        router.refresh();
      }
    }
    if (state.status === "error") {
      toast.error(state.message);
    }
  }, [router, redirectOnSuccess, state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          Delete
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Transfer</DialogTitle>
          <DialogDescription>
            Are you sure you want to permanently delete this transfer request?
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction}>
          <input type="hidden" name="id" value={id} />
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <SubmitButton
              label="Delete"
              loadingLabel="Deleting…"
              variant="destructive"
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
