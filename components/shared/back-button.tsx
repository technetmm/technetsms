"use client";

import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

export function BackButton({ ...props }: React.ComponentProps<typeof Button>) {
  const router = useRouter();
  const t = useTranslations("Common");

  return (
    <Button className="cursor-pointer" onClick={() => router.back()} {...props}>
      {t("back")}
    </Button>
  );
}
