"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon, UnlinkIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  deleteStudent,
  unlinkStudent,
} from "@/app/(school)/school/students/actions";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

const initialState: ActionState = { status: "idle" };

export function StudentRowActions({
  id,
  name,
  userId,
}: {
  id: string;
  name: string;
  userId: string | null;
}) {
  const t = useTranslations("SchoolEntities.students.table");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [unlinkDialogOpen, setUnlinkDialogOpen] = useState(false);

  const onView = () => {
    router.push(`/school/students/${id}`);
  };

  const onEdit = () => {
    router.push(`/school/students/${id}/edit`);
  };

  const onDelete = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      const state = await deleteStudent(initialState, formData);
      if (state.status === "success") {
        toast.success(state.message ?? t("messages.deleted"));
        setDeleteDialogOpen(false);
        setOpen(false);
        router.refresh();
        return;
      }
      if (state.status === "error") {
        toast.error(state.message ?? t("messages.deleteFailed"));
      }
    });
  };

  const onUnlink = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      const state = await unlinkStudent(initialState, formData);
      if (state.status === "success") {
        toast.success(state.message ?? t("messages.unlinked"));
        setUnlinkDialogOpen(false);
        setOpen(false);
        router.refresh();
        return;
      }
      if (state.status === "error") {
        toast.error(state.message ?? t("messages.unlinkFailed"));
      }
    });
  };

  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t("actions.more")}
          >
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem disabled={pending} onSelect={onView}>
            {t("actions.view")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={onEdit}>
            {t("actions.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={pending}
            variant="destructive"
            onSelect={() => setDeleteDialogOpen(true)}
          >
            {t("actions.delete")}
          </DropdownMenuItem>
          {userId && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={pending}
                onSelect={() => setUnlinkDialogOpen(true)}
              >
                {t("actions.unlink")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDialog.description", { name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={onDelete}
              disabled={pending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {pending ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={unlinkDialogOpen} onOpenChange={setUnlinkDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("unlinkDialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("unlinkDialog.description", { name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={onUnlink} disabled={pending}>
              {pending ? t("unlinking") : t("unlink")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
