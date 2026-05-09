// Test script to verify auto-refresh works in all app states (background, foreground, inactive)
// This tests the enhanced notification system with IndexedDB storage

console.log('Testing Background Notification Auto-Refresh System');

// Test 1: Simulate notification when app is active (foreground)
function testActiveAppNotification() {
  console.log('\n=== Test 1: Active App Notification ===');
  const event = new CustomEvent('sms:push-notification', {
    detail: {
      payloadType: 'timetable-replacement-class-created',
      title: 'Replacement Class Scheduled',
      body: 'Test notification while app is active'
    }
  });
  window.dispatchEvent(event);
  console.log('Sent notification to active app');
}

// Test 2: Check IndexedDB storage and retrieval
function testIndexedDBStorage() {
  console.log('\n=== Test 2: IndexedDB Storage ===');
  
  // Simulate storing a notification (like service worker would do)
  const testNotification = {
    payloadType: 'timetable-replacement-class-updated',
    title: 'Replacement Class Updated',
    body: 'Test notification stored in background',
    timestamp: Date.now()
  };
  
  const request = indexedDB.open('SMSNotificationsDB', 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains('notifications')) {
      db.createObjectStore('notifications', { keyPath: 'timestamp' });
    }
  };
  
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction(['notifications'], 'readwrite');
    const store = transaction.objectStore('notifications');
    
    store.add(testNotification).onsuccess = () => {
      console.log('Stored test notification in IndexedDB');
      
      // Now test retrieval (like app activation would do)
      setTimeout(() => {
        console.log('Simulating app becoming active...');
        testAppActivationRetrieval();
      }, 1000);
    };
  };
}

// Test 3: Simulate app activation and notification retrieval
function testAppActivationRetrieval() {
  console.log('\n=== Test 3: App Activation Retrieval ===');
  
  const request = indexedDB.open('SMSNotificationsDB', 1);
  request.onsuccess = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains('notifications')) {
      console.log('No notifications store found');
      return;
    }
    
    const transaction = db.transaction(['notifications'], 'readwrite');
    const store = transaction.objectStore('notifications');
    const getAllRequest = store.getAll();
    
    getAllRequest.onsuccess = () => {
      const notifications = getAllRequest.result;
      console.log(`Found ${notifications.length} stored notifications:`, notifications);
      
      if (notifications.length > 0) {
        // Simulate processing each notification
        notifications.forEach((notification) => {
          console.log('Processing stored notification:', notification);
          const event = new CustomEvent('sms:push-notification', {
            detail: {
              payloadType: notification.payloadType,
              title: notification.title,
              body: notification.body
            }
          });
          window.dispatchEvent(event);
        });
        
        // Clear processed notifications
        const clearRequest = store.clear();
        clearRequest.onsuccess = () => {
          console.log('Cleared processed notifications');
        };
      }
    };
  };
}

// Test 4: Test visibility change detection
function testVisibilityChange() {
  console.log('\n=== Test 4: Visibility Change Detection ===');
  console.log('Current visibility state:', document.visibilityState);
  
  // Simulate visibility change to visible
  Object.defineProperty(document, 'visibilityState', {
    writable: true,
    value: 'visible'
  });
  
  const visibilityChangeEvent = new Event('visibilitychange');
  document.dispatchEvent(visibilityChangeEvent);
  console.log('Dispatched visibilitychange event');
}

// Test 5: Test window focus detection
function testWindowFocus() {
  console.log('\n=== Test 5: Window Focus Detection ===');
  const focusEvent = new Event('focus');
  window.dispatchEvent(focusEvent);
  console.log('Dispatched window focus event');
}

// Test 6: Service worker message simulation
function testServiceWorkerMessage() {
  console.log('\n=== Test 6: Service Worker Message ===');
  const messageEvent = new MessageEvent('message', {
    data: {
      type: 'sms:push-notification',
      detail: {
        payloadType: 'timetable-replacement-class-deleted',
        title: 'Replacement Class Deleted',
        body: 'Test from service worker'
      }
    }
  });
  window.dispatchEvent(messageEvent);
  console.log('Dispatched service worker message');
}

// Run all tests
console.log('Starting comprehensive notification system tests...\n');

// Test sequence
setTimeout(() => {
  testActiveAppNotification();
}, 100);

setTimeout(() => {
  testIndexedDBStorage();
}, 500);

setTimeout(() => {
  testVisibilityChange();
}, 3000);

setTimeout(() => {
  testWindowFocus();
}, 3500);

setTimeout(() => {
  testServiceWorkerMessage();
}, 4000);

console.log('\nTest Instructions:');
console.log('1. Open browser console on any timetable page');
console.log('2. Run: testActiveAppNotification()');
console.log('3. Run: testIndexedDBStorage()');
console.log('4. Run: testVisibilityChange()');
console.log('5. Run: testWindowFocus()');
console.log('6. Run: testServiceWorkerMessage()');
console.log('\nExpected behavior:');
console.log('- Active notifications should trigger immediate auto-refresh');
console.log('- Stored notifications should be processed when app becomes active');
console.log('- Visibility and focus changes should trigger notification processing');
console.log('- Service worker messages should be converted to custom events');

// Export functions for manual testing
window.testNotificationSystem = {
  testActiveAppNotification,
  testIndexedDBStorage,
  testAppActivationRetrieval,
  testVisibilityChange,
  testWindowFocus,
  testServiceWorkerMessage
};

console.log('\nTest functions available as window.testNotificationSystem.*');
console.log('Example: window.testNotificationSystem.testActiveAppNotification()');
