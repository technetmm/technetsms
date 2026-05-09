importScripts(
  "https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js",
);

const urlParams = new URLSearchParams(location.search);
const configStr = urlParams.get("firebaseConfig");

// IndexedDB for storing background notifications
function storeNotificationForLater(notification) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("SMSNotificationsDB", 1);
    console.log(request);

    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      console.log("Working in the onupgradeneeded");
      const db = request.result;
      if (!db.objectStoreNames.contains("notifications")) {
        db.createObjectStore("notifications", { keyPath: "timestamp" });
      }
    };

    request.onsuccess = () => {
      console.log("Working in the onsuccess");
      const db = request.result;
      const transaction = db.transaction(["notifications"], "readwrite");
      const store = transaction.objectStore("notifications");

      const addRequest = store.add(notification);
      addRequest.onsuccess = () => resolve();
      addRequest.onerror = () => reject(addRequest.error);
    };
  });
}

if (configStr) {
  try {
    const firebaseConfig = JSON.parse(decodeURIComponent(configStr));
    firebase.initializeApp(firebaseConfig);
  } catch (error) {
    console.error(
      "[firebase-messaging-sw.js] Failed to parse Firebase config",
      error,
    );
  }

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    console.log(
      "[firebase-messaging-sw.js] Received background message ",
      payload,
      clients,
    );

    const notificationTitle =
      payload.notification?.title || payload.data?.title || "New Notification";
    const notificationOptions = {
      body:
        payload.notification?.body ||
        payload.data?.body ||
        "You have a new message.",
      icon: "/next.svg",
      badge: "/next.svg",
      data: {
        url: payload.data?.url || "/",
        type: payload.data?.type || "generic",
        payloadType:
          payload.data?.payloadType || payload.data?.type || "generic",
      },
    };

    self.registration.showNotification(notificationTitle, notificationOptions);

    // Forward to client-side listener for auto-refresh functionality
    const payloadType =
      payload.data?.payloadType || payload.data?.type || "generic";
    const timetablePrefixes = [
      "timetable-slot",
      "timetable-class",
      "timetable-replacement-class",
      "class-action-request",
    ];

    if (timetablePrefixes.some((prefix) => payloadType.startsWith(prefix))) {
      console.log("Working on timetable notification", payloadType);
      // Try to send message to all clients to trigger auto-refresh
      clients.matchAll({ includeUncontrolled: true }).then((clients) => {
        let hasActiveClient = false;

        console.log(clients);
        clients.forEach((client) => {
          console.log("Client => ", client);
          // Check if client is focused/visible
          if (client.focused || client.visibilityState === "visible") {
            hasActiveClient = true;
          }

          client.postMessage({
            type: "sms:push-notification",
            detail: {
              payloadType: payloadType,
              title: payload.notification?.title || payload.data?.title,
              body: payload.notification?.body || payload.data?.body,
            },
          });
        });

        // If no active clients, store notification for when app becomes active
        if (!hasActiveClient) {
          // Store in IndexedDB for later retrieval when app becomes active
          storeNotificationForLater({
            payloadType,
            title: payload.notification?.title || payload.data?.title,
            body: payload.notification?.body || payload.data?.body,
            timestamp: Date.now(),
          });
        }
      });
    }
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    clients
      .matchAll({
        type: "window",
        includeUncontrolled: true,
      })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.includes(targetUrl) && "focus" in client) {
            return client.focus();
          }
        }

        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }

        return undefined;
      }),
  );
});
