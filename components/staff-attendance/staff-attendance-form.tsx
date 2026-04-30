"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useRef,
  useCallback,
} from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { StaffAttendanceActionState } from "@/app/(school)/school/staff-attendance/actions";
import { getSectionsByStaffAndDay } from "@/app/(school)/school/staff-attendance/actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
} from "@/components/ui/combobox";
import { AttendanceStatus } from "@/app/generated/prisma/enums";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { useTranslations } from "next-intl";
import { NativeSelect, NativeSelectOption } from "../ui/native-select";

const initialState: StaffAttendanceActionState = { status: "idle" };

type Option = { id: string; name: string };

type Props = {
  action: (
    prevState: StaffAttendanceActionState,
    formData: FormData,
  ) => Promise<StaffAttendanceActionState>;
  staff: Option[];
};

export function StaffAttendanceForm({ action, staff }: Props) {
  const t = useTranslations("SchoolEntities.staffAttendance.form");
  const router = useRouter();
  const [state, formAction, pending] = useActionState<
    StaffAttendanceActionState,
    FormData
  >(action, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedStaff, setSelectedStaff] = useState<Option | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus>(
    AttendanceStatus.PRESENT,
  );
  const [filteredSections, setFilteredSections] = useState<Option[]>([]);
  const [remarkLength, setRemarkLength] = useState<number>(0);
  const lastHandledKeyRef = useRef<string>("");

  const resetForm = useCallback(() => {
    setRemarkLength(0);
    setSelectedStaff(null);
    setSelectedDate(today);
    setSelectedStatus(AttendanceStatus.PRESENT);
    setFilteredSections([]);
  }, [today]);

  useEffect(() => {
    if (pending) lastHandledKeyRef.current = "";
  }, [pending]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state?.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.saved"));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      resetForm();
      router.refresh();
    }

    if (state.status === "error") {
      toast.error(state.message ?? t("messages.saveFailed"));
    }
  }, [state, router, t, today, resetForm]);

  // Filter sections based on selected staff and date
  useEffect(() => {
    const filterSections = async () => {
      if (!selectedStaff || !selectedDate) {
        setFilteredSections([]);
        return;
      }

      const date = new Date(selectedDate);
      const dayOfWeek = date.getDay(); // 0 = Sunday, 1 = Monday, etc.

      const dayMap: { [key: number]: string } = {
        0: "SUN",
        1: "MON",
        2: "TUE",
        3: "WED",
        4: "THU",
        5: "FRI",
        6: "SAT",
      };

      const dayString = dayMap[dayOfWeek];

      try {
        // Fetch sections from backend based on staff ID and day of week
        const staffSections = await getSectionsByStaffAndDay(
          selectedStaff.id,
          dayString,
        );

        setFilteredSections(staffSections);
      } catch (error) {
        console.error("Error fetching sections:", error);
        setFilteredSections([]);
      }
    };

    filterSections();
  }, [selectedStaff?.id, selectedDate, selectedStaff]);

  return (
    <form ref={formRef} action={formAction} className="space-y-6">
      <input type="hidden" name="staffId" value={selectedStaff?.id ?? ""} />

      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label>{t("staff")}</Label>
            <Combobox
              items={staff}
              value={selectedStaff}
              onValueChange={(value: Option | null) => setSelectedStaff(value)}
              itemToStringLabel={(item) => item?.name ?? ""}
            >
              <ComboboxInput placeholder={t("searchStaff")} />
              <ComboboxContent>
                <ComboboxEmpty>{t("noStaffFound")}</ComboboxEmpty>
                <ComboboxList>
                  {(item: Option) => (
                    <ComboboxItem key={item.id} value={item}>
                      {item.name}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="formDate">{t("date")}</Label>
            <Input
              id="formDate"
              name="date"
              type="date"
              value={selectedDate}
              max={new Date().toISOString().split("T")[0]}
              onChange={(e) => setSelectedDate(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="formSectionId">{t("section")}</Label>
            <NativeSelect
              name="sectionId"
              id="formSectionId"
              className="w-full"
              disabled={
                !selectedStaff || !selectedDate || filteredSections.length === 0
              }
            >
              <NativeSelectOption value="">
                {t("selectSection")}
              </NativeSelectOption>
              {filteredSections.map((section) => (
                <NativeSelectOption key={section.id} value={section.id}>
                  {section.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="formStatus">{t("status")}</Label>
            <Select
              name="status"
              value={selectedStatus}
              onValueChange={(value) =>
                setSelectedStatus(value as AttendanceStatus)
              }
            >
              <SelectTrigger id="formStatus" className="w-full">
                <SelectValue placeholder={t("selectStatus")} />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={AttendanceStatus.PRESENT}>
                  {t("statusOptions.present")}
                </SelectItem>
                <SelectItem value={AttendanceStatus.ABSENT}>
                  {t("statusOptions.absent")}
                </SelectItem>
                <SelectItem value={AttendanceStatus.LATE}>
                  {t("statusOptions.late")}
                </SelectItem>
                <SelectItem value={AttendanceStatus.LEAVE}>
                  {t("statusOptions.leave")}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="formRemark">{t("remark")}</Label>
            <Textarea
              id="formRemark"
              name="remark"
              placeholder={t("remarkPlaceholder")}
              className="w-full max-h-50"
              rows={3}
              maxLength={500}
              onChange={(e) => setRemarkLength(e.target.value.length)}
            />
            <div className="text-xs text-muted-foreground text-right">
              {remarkLength}/500
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <SubmitButton label={t("save")} loadingLabel={t("saving")} />
      </div>
    </form>
  );
}
