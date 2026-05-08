importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js");

const urlParams = new URLSearchParams(location.search);
const configStr = urlParams.get("firebaseConfig");

if (configStr) {
  try {
    const firebaseConfig = JSON.parse(decodeURIComponent(configStr));
    firebase.initializeApp(firebaseConfig);
  } catch (error) {
    console.error("[firebase-messaging-sw.js] Failed to parse Firebase config", error);
  }

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
  console.log("[firebase-messaging-sw.js] Received background message ", payload);
  
  const notificationTitle = payload.notification?.title || payload.data?.title || "New Notification";
  const notificationOptions = {
    body: payload.notification?.body || payload.data?.body || "You have a new message.",
    icon: "/next.svg",
    badge: "/next.svg",
    data: {
      url: payload.data?.url || "/",
      type: payload.data?.type || "generic",
    },
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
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
