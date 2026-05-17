"use client";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { TableFilterSelect } from "@/components/shared/table-filter-select";
import { parseTextParam } from "@/lib/table-filters";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import useInvalidParams from "@/hooks/use-invalid-params";
import { EnrollmentStatus } from "@/app/generated/prisma/enums";

export function EnrollmentFilters({
  q,
  status,
  enrolledFrom,
  enrolledTo,
}: {
  q?: string;
  status?: string;
  enrolledFrom?: string;
  enrolledTo?: string;
}) {
  const t = useTranslations("SchoolEntities.enrollments.filters");
  const commonT = useTranslations("Common");

  useInvalidParams(
    {
      status: {
        value: status,
        allowedValues: [
          EnrollmentStatus.ACTIVE,
          EnrollmentStatus.COMPLETED,
          EnrollmentStatus.DROPPED,
        ] as const,
      },
    },
    "/school/enrollments",
  );

  return (
    <form method="get" className="grid gap-4 md:grid-cols-4">
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor="q">{t("search")}</Label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder={t("searchPlaceholder")}
        />
      </div>
      <TableFilterSelect
        id="status"
        name="status"
        label={t("status")}
        placeholder={t("allStatuses")}
        defaultValue={status}
        options={[
          { value: EnrollmentStatus.ACTIVE, label: t("statusOptions.active") },
          {
            value: EnrollmentStatus.COMPLETED,
            label: t("statusOptions.completed"),
          },
          {
            value: EnrollmentStatus.DROPPED,
            label: t("statusOptions.dropped"),
          },
        ]}
      />
      <div className="grid gap-2">
        <Label htmlFor="enrolledFrom">{t("enrolledFrom")}</Label>
        <Input
          id="enrolledFrom"
          name="enrolledFrom"
          type="date"
          defaultValue={parseTextParam(enrolledFrom)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="enrolledTo">{t("enrolledTo")}</Label>
        <Input
          id="enrolledTo"
          name="enrolledTo"
          type="date"
          defaultValue={parseTextParam(enrolledTo)}
        />
      </div>
      <div className="flex items-end gap-2">
        <Button type="submit">{commonT("apply")}</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => (window.location.href = "/school/enrollments")}
        >
          {commonT("reset")}
        </Button>
      </div>
    </form>
  );
}
