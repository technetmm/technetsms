"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  deleteStaff,
} from "@/app/(school)/school/staff/actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function StaffRowActionsMenu({
  staffId,
}: {
  staffId: string;
}) {
  const router = useRouter();
  const t = useTranslations("SchoolEntities.staff.table");
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const onView = () => {
    router.push(`/school/staff/${staffId}`);
  };

  const onEdit = () => {
    router.push(`/school/staff/${staffId}/edit`);
  };

  const onDelete = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", staffId);

      try {
        await deleteStaff(formData);
        setOpen(false);
        router.refresh();
      } catch (error) {
        const message =
          error instanceof Error ? error.message : t("actions.delete");
        toast.error(message);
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
            onSelect={onDelete}
          >
            {t("actions.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
