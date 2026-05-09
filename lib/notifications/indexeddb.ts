/**
 * SMSNotificationsDB - IndexedDB for client-side notification storage
 * Used to store notifications when the app is in background or offline
 */

export interface StoredNotification {
  id?: string;
  payloadType: string;
  title?: string;
  body?: string;
  timestamp: number;
  data?: any;
}

export interface CreateNotificationData {
  payloadType: string;
  title?: string;
  body?: string;
  data?: any;
}

export class SMSNotificationsDB {
  private static DB_NAME = 'SMSNotificationsDB';
  private static DB_VERSION = 1;
  private static STORE_NAME = 'notifications';

  static async open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);

      request.onerror = () => {
        reject(new Error(`Failed to open database: ${request.error}`));
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        
        if (!db.objectStoreNames.contains(this.STORE_NAME)) {
          const store = db.createObjectStore(this.STORE_NAME, { 
            keyPath: 'id', 
            autoIncrement: true 
          });
          store.createIndex('timestamp', 'timestamp', { unique: false });
          store.createIndex('payloadType', 'payloadType', { unique: false });
        }
      };
    });
  }

  static async addNotification(notification: CreateNotificationData): Promise<string> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.STORE_NAME], 'readwrite');
      const store = transaction.objectStore(this.STORE_NAME);
      
      const notificationWithTimestamp = {
        ...notification,
        timestamp: Date.now(),
      };

      const request = store.add(notificationWithTimestamp);

      request.onsuccess = () => {
        resolve(String(request.result));
        db.close();
      };

      request.onerror = () => {
        reject(new Error(`Failed to add notification: ${request.error}`));
        db.close();
      };
    });
  }

  static async getAllNotifications(): Promise<StoredNotification[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.STORE_NAME], 'readonly');
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.getAll();

      request.onsuccess = () => {
        resolve(request.result);
        db.close();
      };

      request.onerror = () => {
        reject(new Error(`Failed to get notifications: ${request.error}`));
        db.close();
      };
    });
  }

  static async clearNotifications(): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.STORE_NAME], 'readwrite');
      const store = transaction.objectStore(this.STORE_NAME);
      const request = store.clear();

      request.onsuccess = () => {
        resolve();
        db.close();
      };

      request.onerror = () => {
        reject(new Error(`Failed to clear notifications: ${request.error}`));
        db.close();
      };
    });
  }

  static async deleteOldNotifications(olderThanMs: number = 7 * 24 * 60 * 60 * 1000): Promise<number> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction([this.STORE_NAME], 'readwrite');
      const store = transaction.objectStore(this.STORE_NAME);
      const index = store.index('timestamp');
      const cutoffTime = Date.now() - olderThanMs;
      
      const request = index.openCursor(IDBKeyRange.upperBound(cutoffTime));
      let deletedCount = 0;

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest).result;
        if (cursor) {
          cursor.delete();
          deletedCount++;
          cursor.continue();
        } else {
          resolve(deletedCount);
          db.close();
        }
      };

      request.onerror = () => {
        reject(new Error(`Failed to delete old notifications: ${request.error}`));
        db.close();
      };
    });
  }
}
