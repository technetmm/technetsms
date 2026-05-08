import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma/client";
import { cleanupExpiredReplacementClasses } from "@/lib/replacement-class";
import { cleanupExpiredCancellations } from "@/lib/class-cancel";

export async function POST(request: NextRequest) {
  const secret = process.env.REPLACEMENT_CLASS_CRON_SECRET?.trim();
  const requestSecret = request.headers.get("x-cron-secret")?.trim();

  if (!secret) {
    return NextResponse.json(
      { error: "Missing REPLACEMENT_CLASS_CRON_SECRET configuration." },
      { status: 500 },
    );
  }

  if (!requestSecret || requestSecret !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [replacementResult, cancellationResult] = await Promise.all([
    cleanupExpiredReplacementClasses(prisma),
    cleanupExpiredCancellations(prisma),
  ]);

  return NextResponse.json({
    replacementClasses: replacementResult,
    cancellations: cancellationResult,
  });
}
