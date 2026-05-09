import { SMSNotificationsDB } from "./indexeddb";

/**
 * Initialize SMSNotificationsDB and ensure it's properly set up
 * This will create database only if it doesn't exist or is corrupted
 */
export async function initializeSMSNotificationsDB(): Promise<void> {
  if (typeof window === "undefined") {
    console.log("SMSNotificationsDB initialization skipped (server-side)");
    return;
  }

  try {
    console.log("Initializing SMSNotificationsDB...");
    
    // Check if database exists and is working first
    const isWorking = await verifySMSNotificationsDB();
    
    if (isWorking) {
      console.log("✅ SMSNotificationsDB already exists and working");
      return;
    }
    
    // Only delete and recreate if database is not working
    await deleteExistingDatabase();
    
    // Then create fresh database
    const db = await SMSNotificationsDB.open();
    console.log("✅ SMSNotificationsDB initialized successfully");
    
    // Close the database connection
    db.close();
  } catch (error) {
    console.error("❌ Failed to initialize SMSNotificationsDB:", error);
    throw error;
  }
}

/**
 * Delete existing SMSNotificationsDB if it exists
 */
async function deleteExistingDatabase(): Promise<void> {
  return new Promise((resolve) => {
    const deleteRequest = indexedDB.deleteDatabase("SMSNotificationsDB");
    
    deleteRequest.onsuccess = () => {
      console.log("🗑️ Existing SMSNotificationsDB deleted");
      resolve();
    };
    
    deleteRequest.onerror = () => {
      console.warn("⚠️ Failed to delete existing SMSNotificationsDB (may not exist)");
      resolve(); // Don't reject, as database might not exist
    };
    
    deleteRequest.onblocked = () => {
      console.warn("⚠️ SMSNotificationsDB deletion blocked - will continue");
      resolve(); // Don't block initialization
    };
  });
}

/**
 * Verify SMSNotificationsDB is working correctly
 */
export async function verifySMSNotificationsDB(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  try {
    // Test adding a notification
    const testId = await SMSNotificationsDB.addNotification({
      payloadType: "test-verification",
      title: "Database Test",
      body: "Testing database functionality",
    });

    // Test retrieving notifications
    const notifications = await SMSNotificationsDB.getAllNotifications();
    const hasTestNotification = notifications.some(n => n.id === testId);

    // Clean up test notification
    await SMSNotificationsDB.clearNotifications();

    console.log("✅ SMSNotificationsDB verification completed");
    return hasTestNotification;
  } catch (error) {
    console.error("❌ SMSNotificationsDB verification failed:", error);
    return false;
  }
}

/**
 * Force reinitialize SMSNotificationsDB if notifications are not working
 */
export async function forceReinitializeSMSNotificationsDB(): Promise<void> {
  console.log("🔄 Force reinitializing SMSNotificationsDB...");
  
  await initializeSMSNotificationsDB();
  
  const isWorking = await verifySMSNotificationsDB();
  
  if (!isWorking) {
    throw new Error("SMSNotificationsDB reinitialization failed");
  }
  
  console.log("✅ SMSNotificationsDB force reinitialization completed");
}
