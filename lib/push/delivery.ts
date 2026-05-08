import { getFirebaseAdmin } from "@/lib/push/firebase-admin";

export type PushNotificationPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  type?: string;
  metadata?: Record<string, unknown>;
};

export type PushSubscriptionTarget = {
  token: string;
};

type PushDeliveryClient = {
  pushSubscription: {
    deleteMany: (args: {
      where: { token: string };
    }) => Promise<{ count: number }>;
  };
};

export async function deliverPushPayloadToSubscriptions(
  db: PushDeliveryClient,
  input: {
    subscriptions: PushSubscriptionTarget[];
    payload: PushNotificationPayload;
  },
) {
  const messaging = getFirebaseAdmin();
  if (!messaging) {
    return {
      sentCount: 0,
      removedCount: 0,
      failedCount: input.subscriptions.length,
    };
  }

  let sentCount = 0;
  let removedCount = 0;
  let failedCount = 0;

  for (const subscription of input.subscriptions) {
    console.log("Token => ", subscription.token);
    try {
      await messaging.send({
        token: subscription.token,
        notification: {
          title: input.payload.title,
          body: input.payload.body,
        },
        data: {
          url: input.payload.url,
          tag: input.payload.tag,
          type: input.payload.type || "generic-push",
          ...(input.payload.metadata
            ? { metadata: JSON.stringify(input.payload.metadata) }
            : {}),
        },
        android: {
          notification: {
            tag: input.payload.tag,
          },
        },
        webpush: {
          fcmOptions: {
            link: input.payload.url,
          },
        },
      });
      sentCount += 1;
    } catch (error: any) {
      failedCount += 1;
      // Handle invalid tokens (equivalent to 404/410 in web-push)
      if (
        error.code === "messaging/registration-token-not-registered" ||
        error.code === "messaging/invalid-registration-token"
      ) {
        const deleted = await db.pushSubscription.deleteMany({
          where: { token: subscription.token },
        });
        removedCount += deleted.count;
      } else {
        console.error("FCM delivery error:", error);
      }
    }
  }

  return {
    sentCount,
    removedCount,
    failedCount,
  };
}
