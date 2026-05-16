import { UserRole } from "@/app/generated/prisma/enums";
import { Session } from "next-auth";
import { TABLE_FILTER_ALL_VALUE } from "./table-filters";
import { toast } from "sonner";

export const checkRole = (user: Session["user"], role: UserRole) => {
  return user.role === role;
};

export function uniqueBy(items: any[], key: string = "id") {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item[key])) return false;
    seen.add(item[key]);
    return true;
  });
}

export function checkInvalidParams(
  params: Record<
    string,
    {
      value: string | undefined;
      allowedValues: readonly string[];
    }
  >,
  resetURL: string,
) {
  const invalidParams = Object.entries(params)
    .filter(([key, { value, allowedValues }]) => {
      const params = window && new URLSearchParams(window.location.search);
      const paramsValue = params.get(key);
      return (
        (value &&
          value !== TABLE_FILTER_ALL_VALUE &&
          !allowedValues.includes(value)) ||
        (paramsValue &&
          paramsValue !== TABLE_FILTER_ALL_VALUE &&
          !allowedValues.includes(paramsValue))
      );
    })
    .map(([key]) => key);

  console.log(invalidParams);

  if (invalidParams.length > 0) {
    // Remove invalid params
    toast.error("Invalid filter");
    const params = new URLSearchParams(window.location.search);
    invalidParams.forEach((key) => params.delete(key));
    window.history.replaceState(null, "", `${resetURL}?${params.toString()}`);
  }
}
