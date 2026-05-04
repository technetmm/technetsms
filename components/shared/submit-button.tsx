"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function SubmitButton({
  label,
  loadingLabel,
  ...props
}: {
  label: string;
  loadingLabel?: string;
} & React.ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending} {...props}>
      {pending ? (loadingLabel ?? "Saving...") : label}
    </Button>
  );
}
