/**
 * Test utilities for the notification system
 * These functions can be used to verify that notifications are working correctly
 */

import { createNotification, createWelcomeNotification, createRoleBasedNotifications } from "./creator";
import { SMSNotificationsDB } from "./indexeddb";
import { UserRole } from "@/app/generated/prisma/enums";

/**
 * Test notification creation in database
 */
export async function testDatabaseNotification(userId: string) {
  console.log("Testing database notification creation...");
  
  try {
    const notification = await createNotification({
      userId,
      type: "test",
      title: "Test Notification",
      message: "This is a test notification to verify the system is working.",
      metadata: {
        category: "test",
        timestamp: new Date().toISOString(),
      },
    });

    console.log("✅ Database notification created:", notification.id);
    return notification;
  } catch (error) {
    console.error("❌ Failed to create database notification:", error);
    throw error;
  }
}

/**
 * Test welcome notification creation
 */
export async function testWelcomeNotification(userId: string, userName?: string) {
  console.log("Testing welcome notification creation...");
  
  try {
    const notification = await createWelcomeNotification(userId, userName);
    console.log("✅ Welcome notification created:", notification?.id);
    return notification;
  } catch (error) {
    console.error("❌ Failed to create welcome notification:", error);
    throw error;
  }
}

/**
 * Test role-based notifications
 */
export async function testRoleBasedNotifications(userId: string, role: UserRole, userName?: string) {
  console.log("Testing role-based notifications for role:", role);
  
  try {
    const result = await createRoleBasedNotifications(userId, role, userName);
    console.log("✅ Role-based notifications created:", result);
    return result;
  } catch (error) {
    console.error("❌ Failed to create role-based notifications:", error);
    throw error;
  }
}

/**
 * Test IndexedDB notification storage
 */
export async function testIndexedDBStorage() {
  console.log("Testing IndexedDB notification storage...");
  
  try {
    // Test adding a notification
    const id = await SMSNotificationsDB.addNotification({
      payloadType: "test-timetable-slot",
      title: "Test Background Notification",
      body: "This is a test notification stored in IndexedDB",
      data: { test: true },
    });

    console.log("✅ IndexedDB notification stored:", id);

    // Test retrieving notifications
    const notifications = await SMSNotificationsDB.getAllNotifications();
    console.log("✅ Retrieved notifications from IndexedDB:", notifications.length);

    // Test clearing notifications
    await SMSNotificationsDB.clearNotifications();
    console.log("✅ Cleared notifications from IndexedDB");

    return true;
  } catch (error) {
    console.error("❌ Failed IndexedDB test:", error);
    throw error;
  }
}

/**
 * Run all notification system tests
 */
export async function runNotificationTests(userId: string, userRole: UserRole, userName?: string) {
  console.log("🧪 Running notification system tests...");
  
  const results = {
    database: false,
    welcome: false,
    roleBased: false,
    indexedDB: false,
  };

  try {
    // Test database notification
    await testDatabaseNotification(userId);
    results.database = true;

    // Test welcome notification
    await testWelcomeNotification(userId, userName);
    results.welcome = true;

    // Test role-based notifications
    await testRoleBasedNotifications(userId, userRole, userName);
    results.roleBased = true;

    // Test IndexedDB (client-side only)
    if (typeof window !== "undefined") {
      await testIndexedDBStorage();
      results.indexedDB = true;
    }

    console.log("✅ All notification tests completed:", results);
    return results;
  } catch (error) {
    console.error("❌ Notification tests failed:", error);
    return results;
  }
}
