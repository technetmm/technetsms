"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import {
  createStudent,
  updateStudent,
  type StudentActionState,
} from "@/app/(school)/school/students/actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SubmitButton } from "@/components/shared/submit-button";

type StudentFormData = {
  id?: string;
  name: string;
  otherName?: string | null;
  gender: "MALE" | "FEMALE" | "OTHER";
  dob?: string | null;
  admissionDate: string;
  fatherName?: string | null;
  motherName?: string | null;
  phone?: string | null;
  address?: string | null;
  status: "ACTIVE" | "INACTIVE" | "GRADUATED";
  email?: string | null;
  hasLinkedAccount?: boolean;
};

const initialState: StudentActionState = { status: "idle" };

export function StudentForm({
  mode,
  initialData,
}: {
  mode: "create" | "edit";
  initialData?: StudentFormData;
}) {
  const router = useRouter();
  const t = useTranslations("StudentForm");
  const action = mode === "create" ? createStudent : updateStudent;
  const [state, formAction, pending] = useActionState<
    StudentActionState,
    FormData
  >(action, initialState);
  const [createAccount, setCreateAccount] = useState(false);
  const hasLinkedAccount = Boolean(initialData?.hasLinkedAccount);
  const lastHandledKeyRef = useRef<string>("");

  useEffect(() => {
    if (pending) {
      lastHandledKeyRef.current = "";
    }
  }, [pending]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.studentSaved"));
      router.push("/school/students");
    }

    if (state.status === "error") {
      toast.error(state.message ?? t("messages.unableToSave"));
    }
  }, [router, state, t]);

  return (
    <form action={formAction} className="space-y-6">
      {mode === "edit" && initialData?.id ? (
        <input type="hidden" name="id" value={initialData.id} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("personalInfo.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="name">{t("personalInfo.fullName.label")}</Label>
            <Input
              id="name"
              name="name"
              defaultValue={initialData?.name}
              placeholder={t("personalInfo.fullName.placeholder")}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="otherName">
              {t("personalInfo.otherName.label")}
            </Label>
            <Input
              id="otherName"
              name="otherName"
              defaultValue={initialData?.otherName ?? ""}
              placeholder={t("personalInfo.otherName.placeholder")}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="gender">{t("personalInfo.gender.label")}</Label>
            <Select name="gender" defaultValue={initialData?.gender ?? "MALE"}>
              <SelectTrigger id="gender" className="w-full">
                <SelectValue
                  placeholder={t("personalInfo.gender.placeholder")}
                />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="MALE">
                  {t("personalInfo.gender.male")}
                </SelectItem>
                <SelectItem value="FEMALE">
                  {t("personalInfo.gender.female")}
                </SelectItem>
                <SelectItem value="OTHER">
                  {t("personalInfo.gender.other")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="dob">{t("personalInfo.dateOfBirth.label")}</Label>
            <Input
              id="dob"
              name="dob"
              type="date"
              defaultValue={initialData?.dob ?? ""}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="admissionDate">
              {t("personalInfo.admissionDate.label")}
            </Label>
            <Input
              id="admissionDate"
              name="admissionDate"
              type="date"
              defaultValue={initialData?.admissionDate}
              required
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("parentInfo.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="fatherName">
              {t("parentInfo.fatherName.label")}
            </Label>
            <Input
              id="fatherName"
              name="fatherName"
              placeholder={t("parentInfo.fatherName.placeholder")}
              defaultValue={initialData?.fatherName ?? ""}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="motherName">
              {t("parentInfo.motherName.label")}
            </Label>
            <Input
              id="motherName"
              name="motherName"
              placeholder={t("parentInfo.motherName.placeholder")}
              defaultValue={initialData?.motherName ?? ""}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("contactInfo.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="phone">{t("contactInfo.phone.label")}</Label>
            <Input
              id="phone"
              name="phone"
              defaultValue={initialData?.phone ?? ""}
              placeholder={t("contactInfo.phone.placeholder")}
            />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="address">{t("contactInfo.address.label")}</Label>
            <Textarea
              id="address"
              name="address"
              placeholder={t("contactInfo.address.placeholder")}
              defaultValue={initialData?.address ?? ""}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("status.title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="status">{t("status.label")}</Label>
            <Select
              name="status"
              defaultValue={initialData?.status ?? "ACTIVE"}
            >
              <SelectTrigger id="status" className="w-full">
                <SelectValue placeholder={t("status.placeholder")} />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value="ACTIVE">{t("status.active")}</SelectItem>
                <SelectItem value="INACTIVE">{t("status.inactive")}</SelectItem>
                <SelectItem value="GRADUATED">
                  {t("status.graduated")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("account.title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {mode === "create" ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="createAccount"
                checked={createAccount}
                onChange={(event) => setCreateAccount(event.target.checked)}
              />
              {t("account.createAccountLabel")}
            </label>
          ) : (
            <p className="text-sm text-muted-foreground">
              {hasLinkedAccount
                ? t("account.hasAccountMessage")
                : t("account.noAccountMessage")}
            </p>
          )}

          {mode === "create" && !createAccount ? null : (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="email">{t("account.email.label")}</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  defaultValue={initialData?.email ?? ""}
                />
              </div>
              {mode === "create" || (mode === "edit" && !hasLinkedAccount) ? (
                <div className="grid gap-2">
                  <Label htmlFor="password">
                    {t("account.password.label")}
                  </Label>
                  <PasswordInput id="password" name="password" />
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-2">
        <SubmitButton
          label={
            mode === "create"
              ? t("buttons.createStudent")
              : t("buttons.saveChanges")
          }
          loadingLabel={
            mode === "create" ? t("buttons.creating") : t("buttons.saving")
          }
        />
      </div>
      {state.status === "error" ? (
        <p className="text-sm text-destructive">{state.message}</p>
      ) : null}
    </form>
  );
}
