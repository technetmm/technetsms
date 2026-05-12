"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  markTeacherAttendance,
  TeacherActionState,
  getTeacherSectionsByStudentAndDate,
} from "@/app/(teacher)/teacher/actions";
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
import { Input } from "@/components/ui/input";
import { useTranslations } from "next-intl";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "../ui/combobox";
import { NativeSelect, NativeSelectOption } from "../ui/native-select";
import { Textarea } from "../ui/textarea";
import { AttendanceStatus } from "@/app/generated/prisma/enums";

const initialState: TeacherActionState = { status: "idle" };

type EnrollmentOption = {
  id: string;
  name: string;
  requiresLeaveStatus?: boolean;
};

export function TeacherAttendanceForm({
  students,
  defaultDate,
}: {
  students: EnrollmentOption[];
  defaultDate: string;
}) {
  const t = useTranslations("SchoolEntities.attendance.form");
  const router = useRouter();
  const [state, formAction, pending] = useActionState<
    TeacherActionState,
    FormData
  >(markTeacherAttendance, initialState);

  const [selectedStudent, setSelectedStudent] =
    useState<EnrollmentOption | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate);
  const [selectedStatus, setSelectedStatus] = useState<AttendanceStatus>(
    AttendanceStatus.PRESENT,
  );
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [filteredSections, setFilteredSections] = useState<EnrollmentOption[]>(
    [],
  );
  const [remarkLength, setRemarkLength] = useState<number>(0);
  const lastHandledKeyRef = useRef<string>("");
  const selectedSection = filteredSections.find(
    (section) => section.id === selectedSectionId,
  );
  const isCancelledOnlyClass = Boolean(selectedSection?.requiresLeaveStatus);
  const displayedStatus = isCancelledOnlyClass
    ? AttendanceStatus.LEAVE
    : selectedStatus;

  const resetForm = useCallback(() => {
    setRemarkLength(0);
    setSelectedStudent(null);
    setSelectedDate(defaultDate);
    setFilteredSections([]);
    setSelectedSectionId("");
    setSelectedStatus(AttendanceStatus.PRESENT);
  }, [defaultDate]);

  useEffect(() => {
    if (pending) lastHandledKeyRef.current = "";
  }, [pending]);

  // Filter sections based on selected student
  useEffect(() => {
    const filterSections = async () => {
      if (!selectedStudent) {
        setFilteredSections([]);
        return;
      }

      try {
        // Fetch sections from backend based on student ID
        const studentSections = await getTeacherSectionsByStudentAndDate(
          selectedStudent.id,
          selectedDate,
        );

        setFilteredSections(studentSections);
        setSelectedSectionId("");
      } catch (error) {
        console.error("Error fetching sections:", error);
        setFilteredSections([]);
        setSelectedSectionId("");
      }
    };

    filterSections();
  }, [selectedStudent?.id, selectedStudent, selectedDate]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.saved"));
      setTimeout(() => resetForm(), 0);
      router.refresh();
    }
    if (state.status === "error") {
      toast.error(state.message ?? t("messages.saveFailed"));
    }
  }, [defaultDate, resetForm, router, state, t]);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="studentId" value={selectedStudent?.id ?? ""} />

      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="formStudentId">{t("student")}</Label>
            <Combobox
              items={students}
              value={selectedStudent}
              onValueChange={(value: EnrollmentOption | null) => {
                setSelectedStudent(value);
              }}
              itemToStringLabel={(item) => item?.name ?? ""}
            >
              <ComboboxInput
                id="formStudentId"
                placeholder={t("selectStudent")}
              />
              <ComboboxContent>
                <ComboboxEmpty>{t("noItemsFound")}</ComboboxEmpty>
                <ComboboxList>
                  {(item: EnrollmentOption) => (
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
              disabled={!selectedStudent || filteredSections.length === 0}
              className="w-full"
              value={selectedSectionId}
              onChange={(event) => setSelectedSectionId(event.target.value)}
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
            {isCancelledOnlyClass ? (
              <input
                type="hidden"
                name="status"
                value={AttendanceStatus.LEAVE}
              />
            ) : null}
            <Select
              name={isCancelledOnlyClass ? undefined : "status"}
              value={displayedStatus}
              onValueChange={(value) =>
                setSelectedStatus(value as AttendanceStatus)
              }
              disabled={isCancelledOnlyClass}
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
