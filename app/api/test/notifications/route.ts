import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { runNotificationTests } from "@/lib/notifications/test";
import { UserRole } from "@/app/generated/prisma/enums";

/**
 * Test endpoint for notification system
 * GET /api/test/notifications
 * 
 * This endpoint creates test notifications to verify the system is working.
 * It should only be used in development/testing environments.
 */
export async function GET(request: NextRequest) {
  // Only allow in development
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Test endpoint not available in production" },
      { status: 403 }
    );
  }

  try {
    const token = await getToken({ req: request });
    const userId = typeof token?.id === "string" ? token.id : null;
    const userRole = token?.role as UserRole;
    const userName = token?.name as string | undefined;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    console.log("Running notification tests for user:", { userId, userRole, userName });

    const results = await runNotificationTests(userId, userRole, userName);

    return NextResponse.json({
      success: true,
      message: "Notification tests completed",
      results,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Notification test failed:", error);
    return NextResponse.json(
      {
        error: "Test failed",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
