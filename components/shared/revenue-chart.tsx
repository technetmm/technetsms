"use client";

import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  type TooltipProps,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { shortFormatMoney } from "@/lib/formatter";
import { Currency } from "@/app/generated/prisma/enums";

export function RevenueChart({
  data,
  title = "Monthly Revenue",
}: {
  data: Array<{ month: string; value: number }>;
  title?: string;
}) {
  const tooltipStyles: TooltipProps<number, string>["contentStyle"] = {
    backgroundColor: "var(--background)",
    border: "1px solid var(--border)",
    borderRadius: "0.5rem",
    color: "var(--foreground)",
  };

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-70">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 12, left: 0 }}>
            <XAxis
              dataKey="month"
              stroke="var(--muted-foreground)"
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <YAxis
              stroke="var(--muted-foreground)"
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <Tooltip
              contentStyle={tooltipStyles}
              labelStyle={{ color: "var(--foreground)" }}
              itemStyle={{ color: "var(--foreground)" }}
              cursor={{ stroke: "var(--border)" }}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke="var(--primary)"
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
