import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";

type PushSubscriptionBody = {
  token?: string;
};

export async function POST(request: NextRequest) {
  const token = await getToken({ req: request });
  const userId = typeof token?.id === "string" ? token.id : null;

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request
    .json()
    .catch(() => ({}))) as PushSubscriptionBody;
  const fcmToken = payload.token?.trim();

  if (!fcmToken) {
    return NextResponse.json(
      { error: "Invalid subscription payload" },
      { status: 400 },
    );
  }

  await prisma.pushSubscription.upsert({
    where: { token: fcmToken },
    update: {
      userId,
      userAgent: request.headers.get("user-agent"),
    },
    create: {
      userId,
      token: fcmToken,
      userAgent: request.headers.get("user-agent"),
    },
  });

  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const token = await getToken({ req: request });
  const userId = typeof token?.id === "string" ? token.id : null;

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = (await request
    .json()
    .catch(() => ({}))) as PushSubscriptionBody;
  const fcmToken = payload.token?.trim();

  if (fcmToken) {
    await prisma.pushSubscription.deleteMany({
      where: { userId, token: fcmToken },
    });
  } else {
    await prisma.pushSubscription.deleteMany({
      where: { userId },
    });
  }

  return NextResponse.json({ success: true });
}
