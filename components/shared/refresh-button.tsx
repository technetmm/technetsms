"use client";

import React from "react";
import { Button } from "../ui/button";
import { RefreshCcw } from "lucide-react";

export default function RefreshButton() {
  return (
    <Button
      type="button"
      variant={"ghost"}
      size={"icon-sm"}
      className="relative"
      aria-label={"Refresh"}
      onClick={() => window.location.reload()}
    >
      <RefreshCcw className="size-4" />
    </Button>
  );
}
