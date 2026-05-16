"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { TABLE_FILTER_ALL_VALUE } from "@/lib/table-filters";

export default function useInvalidParams(
  params: Record<
    string,
    {
      value: string | undefined;
      allowedValues: readonly string[];
    }
  >,
  resetURL: string,
) {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const invalidParams = Object.entries(params)
      .filter(([key, { value, allowedValues }]) => {
        const paramsValue = new URLSearchParams(searchParams.toString()).get(
          key,
        );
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

    if (invalidParams.length > 0) {
      toast.error("Invalid filter");
      router.replace(resetURL, { scroll: false });
    }
  }, [params, resetURL, router, searchParams]);
}
