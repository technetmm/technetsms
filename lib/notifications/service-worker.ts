import { SMSNotificationsDB } from "./indexeddb";

/**
 * Stores a push notification in IndexedDB for later processing
 * Used when app is in background or offline
 */
export async function storeBackgroundNotification(notification: {
  payloadType: string;
  title?: string;
  body?: string;
  data?: any;
}): Promise<string> {
  try {
    const id = await SMSNotificationsDB.addNotification({
      payloadType: notification.payloadType,
      title: notification.title,
      body: notification.body,
      data: notification.data,
    });
    
    console.log("Stored background notification:", id);
    return id;
  } catch (error) {
    console.error("Failed to store background notification:", error);
    throw error;
  }
}

/**
 * Cleans up old notifications from IndexedDB
 */
export async function cleanupOldNotifications(): Promise<void> {
  try {
    await SMSNotificationsDB.deleteOldNotifications();
    console.log("Cleaned up old notifications");
  } catch (error) {
    console.error("Failed to cleanup old notifications:", error);
  }
}

/**
 * Initialize notification storage in service worker context
 */
export function initializeNotificationStorage() {
  // Clean up old notifications on service worker start
  cleanupOldNotifications().catch(console.error);
}
