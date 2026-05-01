"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Currency } from "@/app/generated/prisma/enums";
import {
  updateSchoolProfileAction,
  type ActionState,
} from "@/app/(school)/school/settings/actions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/shared/submit-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "../ui/combobox";
import { useSession } from "next-auth/react";

const initialState: ActionState = { status: "idle" };

type SchoolProfileFormProps = {
  tenant: {
    name: string;
    slug: string;
    currency: Currency;
    isActive: boolean;
    billingDayOfMonth: number;
  };
  canEdit: boolean;
  userTimeZone: string | null;
};

const FALLBACK_TIME_ZONES = [
  "UTC",
  "Asia/Yangon",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export function SchoolProfileForm({
  tenant,
  canEdit,
  userTimeZone,
}: SchoolProfileFormProps) {
  const t = useTranslations("SettingsSchoolProfileForm");
  const [state, formAction] = useActionState(
    updateSchoolProfileAction,
    initialState,
  );
  const [timeZone, setTimeZone] = useState(userTimeZone ?? "UTC");
  const [timeZonePending, startTimeZoneTransition] = useTransition();
  const timeZoneOptions = useMemo(() => {
    if (typeof Intl.supportedValuesOf === "function") {
      const options = Intl.supportedValuesOf("timeZone");
      return options.length > 0 ? options : FALLBACK_TIME_ZONES;
    }
    return FALLBACK_TIME_ZONES;
  }, []);
  const { update, status } = useSession();

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message ?? t("messages.updated"));
    } else if (state.status === "error") {
      toast.error(state.message ?? t("messages.updateFailed"));
    }
  }, [state, t]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>
            {canEdit ? t("descriptionEditable") : t("descriptionReadOnly")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={canEdit ? formAction : undefined} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="school-name">{t("fields.schoolName")}</Label>
              <Input
                id="school-name"
                name="name"
                defaultValue={tenant.name}
                required
                disabled={!canEdit}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="school-slug">{t("fields.schoolSlug")}</Label>
              <Input
                id="school-slug"
                name="slug"
                defaultValue={tenant.slug}
                required
                disabled={!canEdit}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="school-status">{t("fields.status")}</Label>
              <Input
                id="school-status"
                value={
                  tenant.isActive ? t("status.active") : t("status.disabled")
                }
                readOnly
                className="bg-muted/40"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="school-currency">{t("fields.currency")}</Label>
              <Select
                name="currency"
                defaultValue={tenant.currency}
                disabled={!canEdit}
              >
                <SelectTrigger id="school-currency" className="w-full">
                  <SelectValue placeholder={t("fields.selectCurrency")} />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectItem value={Currency.USD}>USD</SelectItem>
                  <SelectItem value={Currency.MMK}>MMK</SelectItem>
                  <SelectItem value={Currency.THB}>THB</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="billing-day">{t("fields.billingDay")}</Label>
              <Input
                id="billing-day"
                name="billingDayOfMonth"
                type="number"
                min={1}
                max={28}
                defaultValue={tenant.billingDayOfMonth}
                required
                disabled={!canEdit}
              />
            </div>

            {canEdit ? (
              <SubmitButton
                label={t("buttons.save")}
                loadingLabel={t("buttons.saving")}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t("viewOnly")}</p>
            )}
          </form>
        </CardContent>
      </Card>

      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle>{t("timeZone.title")}</CardTitle>
            <CardDescription>{t("timeZone.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid gap-2">
                <Label htmlFor="school-timezone">{t("fields.timeZone")}</Label>
                <Combobox
                  value={timeZone}
                  onValueChange={(value) => setTimeZone(value as string)}
                  items={timeZoneOptions}
                >
                  <ComboboxInput placeholder="Search timezone..." />
                  <ComboboxContent>
                    <ComboboxEmpty>No timezone found.</ComboboxEmpty>
                    <ComboboxList>
                      {(item) => (
                        <ComboboxItem key={item} value={item}>
                          {item}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>
              <Button
                type="button"
                disabled={timeZonePending}
                onClick={() => {
                  startTimeZoneTransition(async () => {
                    try {
                      const response = await fetch("/api/user/time-zone", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ timeZone }),
                      });
                      if (!response.ok) {
                        toast.error(t("messages.timeZoneUpdateFailed"));
                        return;
                      }
                      if (status === "authenticated") update({ timeZone });
                      toast.success(t("messages.timeZoneUpdated"));
                    } catch {
                      toast.error(t("messages.timeZoneUpdateFailed"));
                    }
                  });
                }}
              >
                {timeZonePending
                  ? t("buttons.savingTimeZone")
                  : t("buttons.saveTimeZone")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
