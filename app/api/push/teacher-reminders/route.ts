import { NextRequest, NextResponse } from "next/server";
import { dispatchTeacherReminders } from "@/lib/jobs/teacher-reminder.job";

export async function POST(request: NextRequest) {
  const secret = process.env.PUSH_REMINDER_CRON_SECRET?.trim();
  const requestSecret = request.headers.get("x-cron-secret")?.trim();

  if (!secret) {
    return NextResponse.json(
      { error: "Missing PUSH_REMINDER_CRON_SECRET configuration." },
      { status: 500 },
    );
  }

  if (!requestSecret || requestSecret !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await dispatchTeacherReminders();
  return NextResponse.json(summary);
}
