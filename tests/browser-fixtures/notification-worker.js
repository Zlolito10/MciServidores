/* This worker only runs on the loopback fixture. Import the application's
 * actual message handling and observe its native notification operations. */
const nativeShow = self.registration.showNotification.bind(self.registration);

async function reportObservation(run, stage) {
  if (typeof run !== 'string' || !/^[a-f0-9-]{36}$/.test(run)) return;
  try {
    await fetch('/__browser-tests/fcm-observation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ run, stage }),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Leave the notification functional even if evidence cannot be recorded.
  }
}

self.registration.showNotification = async (title, options) => {
  await nativeShow(title, { ...options, silent: true, requireInteraction: true });
  const payload = options?.data?.FCM_MSG?.data;
  if (payload?.type === 'RECOVERY_SELF_TEST') {
    await reportObservation(payload.recoveryRun, 'background-display');
  }
};

self.addEventListener('notificationclick', (event) => {
  const payload = event.notification?.data?.FCM_MSG?.data;
  if (event.isTrusted && payload?.type === 'RECOVERY_SELF_TEST') {
    event.waitUntil(reportObservation(payload.recoveryRun, 'native-click'));
  }
});

importScripts('/firebase-messaging-logic.js');
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
