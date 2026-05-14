import { prisma } from "@/lib/prisma";
import { UserRole } from "@/app/generated/prisma/enums";

export interface CreateNotificationData {
  userId: string;
  type: string;
  title: string;
  message: string;
  metadata?: any;
  sourceKey?: string;
}

/**
 * Creates a notification in the database
 */
export async function createNotification(data: CreateNotificationData) {
  try {
    const notification = await prisma.notification.create({
      data: {
        userId: data.userId,
        type: data.type,
        title: data.title,
        message: data.message,
        metadata: data.metadata,
        sourceKey: data.sourceKey,
      },
    });

    return notification;
  } catch (error) {
    console.error("Failed to create notification:", error);
    throw error;
  }
}

/**
 * Creates a welcome notification for a new user signing in
 */
export async function createWelcomeNotification(
  userId: string,
  userName?: string,
) {
  // Check if welcome notification already exists
  const hasExisting = await hasNotificationType(userId, "welcome");
  if (hasExisting) {
    console.log("Welcome notification already exists, skipping creation");
    return null;
  }

  const welcomeMessage = userName
    ? `Welcome back, ${userName}! You've successfully signed in.`
    : "Welcome back! You've successfully signed in.";

  return createNotification({
    userId,
    type: "welcome",
    title: "Welcome Back!",
    message: welcomeMessage,
    metadata: {
      category: "auth",
      action: "signin",
    },
  });
}

/**
 * Creates notifications for different user roles on first sign-in
 */
export async function createRoleBasedNotifications(
  userId: string,
  userRole: UserRole,
  userName?: string,
) {
  const notifications: Promise<any>[] = [];

  // Add welcome notification (will skip if already exists)
  notifications.push(createWelcomeNotification(userId, userName));

  // Role-specific notifications
  switch (userRole) {
    case UserRole.SCHOOL_SUPER_ADMIN:
      notifications.push(
        createUniqueNotification({
          userId,
          type: "onboarding",
          title: "School Setup",
          message:
            "Complete your school profile and start adding staff and students.",
          metadata: {
            category: "onboarding",
            action: "setup_school",
            priority: "high",
          },
        }),
      );
      break;

    case UserRole.SCHOOL_ADMIN:
      notifications.push(
        createUniqueNotification({
          userId,
          type: "dashboard",
          title: "Dashboard Overview",
          message:
            "Check your dashboard for recent activities and system updates.",
          metadata: {
            category: "dashboard",
            action: "view_overview",
          },
        }),
      );
      break;

    case UserRole.TEACHER:
      notifications.push(
        createUniqueNotification({
          userId,
          type: "schedule",
          title: "Your Schedule",
          message: "View your teaching schedule and upcoming classes.",
          metadata: {
            category: "schedule",
            action: "view_timetable",
          },
        }),
      );
      break;

    case UserRole.STUDENT:
      notifications.push(
        createUniqueNotification({
          userId,
          type: "enrollment",
          title: "Your Courses",
          message: "Access your enrolled courses and track your progress.",
          metadata: {
            category: "enrollment",
            action: "view_courses",
          },
        }),
      );
      break;
  }

  try {
    const results = await Promise.allSettled(notifications);
    const successful = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    if (failed > 0) {
      console.warn(`Created ${successful} notifications, ${failed} failed`);
    }

    return { successful, failed };
  } catch (error) {
    console.error("Failed to create role-based notifications:", error);
    throw error;
  }
}

/**
 * Checks if user has existing notifications of a specific type
 */
export async function hasNotificationType(
  userId: string,
  type: string,
): Promise<boolean> {
  try {
    const existingNotification = await prisma.notification.findFirst({
      where: {
        userId,
        type,
      },
      select: { id: true },
    });

    return !!existingNotification;
  } catch (error) {
    console.error("Failed to check notification type:", error);
    return false;
  }
}

/**
 * Creates notification only if user doesn't have one of that type
 */
export async function createUniqueNotification(data: CreateNotificationData) {
  const hasExisting = await hasNotificationType(data.userId, data.type);

  if (hasExisting) {
    return null;
  }

  return createNotification(data);
}
