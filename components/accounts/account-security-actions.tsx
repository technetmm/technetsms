"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { UserRole } from "@/app/generated/prisma/enums";
import {
  setUserAccountStatus,
  type UserActionState,
} from "@/app/(school)/school/accounts/actions";
import {
  resetStaffPassword,
  resetStaffTwoFactor,
  type StaffActionState,
} from "@/app/(school)/school/staff/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";

const initialState: StaffActionState = { status: "idle" };
const initialUserActionState: UserActionState = { status: "idle" };

function canManageSecurity(actorRole: UserRole, targetRole: UserRole) {
  if (actorRole === UserRole.SCHOOL_SUPER_ADMIN) {
    return (
      targetRole === UserRole.SCHOOL_ADMIN ||
      targetRole === UserRole.TEACHER ||
      targetRole === UserRole.STUDENT
    );
  }

  if (actorRole === UserRole.SUPER_ADMIN) {
    return (
      targetRole === UserRole.SCHOOL_SUPER_ADMIN ||
      targetRole === UserRole.SCHOOL_ADMIN ||
      targetRole === UserRole.TEACHER ||
      targetRole === UserRole.STUDENT
    );
  }

  return false;
}

function canManageAccountStatus(actorRole: UserRole, targetRole: UserRole) {
  if (actorRole !== UserRole.SCHOOL_SUPER_ADMIN) {
    return false;
  }

  return (
    targetRole === UserRole.SCHOOL_ADMIN ||
    targetRole === UserRole.TEACHER ||
    targetRole === UserRole.STUDENT
  );
}

export function AccountSecurityActions({
  targetUserId,
  actorRole,
  targetRole,
  targetIsActive,
}: {
  targetUserId: string;
  actorRole: UserRole;
  targetRole: UserRole;
  targetIsActive: boolean;
}) {
  const t = useTranslations("SchoolEntities.staff.table.securityActions");
  const staffTableT = useTranslations("SchoolEntities.staff.table");
  const accountT = useTranslations("SchoolAccounts.securityActions");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const canSecurityManage = canManageSecurity(actorRole, targetRole);
  const canStatusManage = canManageAccountStatus(actorRole, targetRole);

  if (!canSecurityManage && !canStatusManage) {
    return null;
  }

  const onResetTwoFactor = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("targetUserId", targetUserId);
      const result = await resetStaffTwoFactor(initialState, formData);

      if (result.status === "success") {
        toast.success(result.message ?? t("messages.twoFactorReset"));
        router.refresh();
        return;
      }

      toast.error(result.message ?? t("messages.twoFactorResetFailed"));
    });
  };

  const onResetPassword = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);
    formData.set("targetUserId", targetUserId);

    startTransition(async () => {
      const result = await resetStaffPassword(initialState, formData);

      if (result.status === "success") {
        toast.success(result.message ?? t("messages.passwordReset"));
        setPasswordDialogOpen(false);
        router.refresh();
        return;
      }

      toast.error(result.message ?? t("messages.passwordResetFailed"));
    });
  };

  const onToggleAccountStatus = () => {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("targetUserId", targetUserId);
      formData.set("nextIsActive", String(!targetIsActive));
      const result = await setUserAccountStatus(initialUserActionState, formData);

      if (result.status === "success") {
        toast.success(
          result.message ??
            (targetIsActive
              ? accountT("messages.disabled")
              : accountT("messages.enabled")),
        );
        setStatusDialogOpen(false);
        setOpen(false);
        router.refresh();
        return;
      }

      toast.error(
        result.message ??
          (targetIsActive
            ? accountT("messages.disableFailed")
            : accountT("messages.enableFailed")),
      );
    });
  };

  return (
    <div className="flex justify-end">
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={staffTableT("actions.more")}
          >
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {canSecurityManage ? (
            <>
              <DropdownMenuItem disabled={pending} onSelect={onResetTwoFactor}>
                {t("buttons.resetTwoFactor")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={pending}
                onSelect={() => setPasswordDialogOpen(true)}
              >
                {t("buttons.resetPassword")}
              </DropdownMenuItem>
            </>
          ) : null}
          {canSecurityManage && canStatusManage ? <DropdownMenuSeparator /> : null}
          {canStatusManage ? (
            <DropdownMenuItem
              disabled={pending}
              className={!targetIsActive ? "text-emerald-700" : undefined}
              onSelect={() => setStatusDialogOpen(true)}
            >
              {targetIsActive
                ? accountT("buttons.disable")
                : accountT("buttons.enable")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={passwordDialogOpen} onOpenChange={setPasswordDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dialog.title")}</DialogTitle>
          </DialogHeader>
          <form className="space-y-4" onSubmit={onResetPassword}>
            <div className="grid gap-2">
              <Label htmlFor={`new-password-${targetUserId}`}>
                {t("dialog.newPassword")}
              </Label>
              <PasswordInput
                id={`new-password-${targetUserId}`}
                name="newPassword"
                minLength={8}
                required
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`confirm-password-${targetUserId}`}>
                {t("dialog.confirmPassword")}
              </Label>
              <PasswordInput
                id={`confirm-password-${targetUserId}`}
                name="confirmPassword"
                minLength={8}
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPasswordDialogOpen(false)}
              >
                {t("dialog.cancel")}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? t("dialog.submitting") : t("dialog.submit")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={statusDialogOpen} onOpenChange={setStatusDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {targetIsActive
                ? accountT("confirm.disableTitle")
                : accountT("confirm.enableTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {targetIsActive
                ? accountT("confirm.disableDescription")
                : accountT("confirm.enableDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {accountT("confirm.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant={targetIsActive ? "destructive" : "default"}
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onToggleAccountStatus();
              }}
            >
              {pending
                ? accountT("confirm.submitting")
                : targetIsActive
                  ? accountT("confirm.disableAction")
                  : accountT("confirm.enableAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
