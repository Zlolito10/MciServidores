import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createNotificationTestServer } from '../scripts/serve-notification-test.mjs';

test('loopback test sends only once and saves only correlated, sanitized observations', async (t) => {
  const deliveries = [];
  const reports = [];
  const server = await createNotificationTestServer({
    port: 0,
    delayMs: 25,
    root: fileURLToPath(new URL('../recovered/hosting/', import.meta.url)),
    deliver: async (target) => {
      deliveries.push(target);
      return { serverAccepted: true, httpStatus: 200 };
    },
    saveReport: async (report) => reports.push(report),
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const base = origin + '/__browser-tests/';
  const session = await fetch(base + 'fcm-session').then(response => response.json());
  const fakeToken = 'synthetic-device-token-only-for-local-tests';
  const send = (source = origin) => fetch(base + 'fcm-self-test', {
    method: 'POST',
    headers: { Origin: source, 'Content-Type': 'application/json', 'x-mci-test-nonce': session.nonce },
    body: JSON.stringify({ consent: true, token: fakeToken }),
  });
  assert.equal((await send('https://example.invalid')).status, 403);
  const sent = await Promise.all([send(), send()]);
  assert.deepEqual(sent.map(response => response.status).sort(), [200, 409]);
  assert.equal(deliveries.length, 1);

  const observe = (run, stage) => fetch(base + 'fcm-observation', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ run, stage }),
  });
  const { run } = deliveries[0];
  assert.equal((await observe(session.nonce, 'background-display')).status, 403);
  assert.equal((await observe(run, 'unrecognized')).status, 403);
  assert.equal((await observe(run, 'background-display')).status, 200);
  assert.equal((await observe(run, 'native-click')).status, 200);
  assert.equal((await observe(run, 'destination-opened')).status, 200);
  assert.equal((await observe(run, 'destination-opened')).status, 200);
  const report = JSON.parse(reports.at(-1));
  assert.deepEqual(Object.keys(report.browserObservations), ['background-display', 'native-click', 'destination-opened']);
  assert.equal(reports.length, 4);
  assert.equal(report.deliveryRequests, 1);
  for (const snapshot of reports) {
    assert.ok(!snapshot.includes(fakeToken));
    assert.ok(!snapshot.includes(run));
    assert.ok(!snapshot.includes(session.nonce));
  }
});

test('fixture records background display only after native show and requires a trusted click for evidence', async () => {
  const [worker, logic] = await Promise.all([
    readFile(new URL('./browser-fixtures/notification-worker.js', import.meta.url), 'utf8'),
    readFile(new URL('../frontend/public/firebase-messaging-logic.js', import.meta.url), 'utf8'),
  ]);
  const handlers = new Map();
  const observed = [];
  const shown = [];
  const opened = [];
  const run = '01234567-0123-0123-0123-0123456789ab';
  let displayAvailable = false;
  let visible = false;
  let forwarded = 0;
  const self = {
    location: { origin: 'http://127.0.0.1:5182' },
    registration: { showNotification: async (title, options) => {
      if (!displayAvailable) throw Error('NATIVE_DISPLAY_UNAVAILABLE');
      shown.push({ title, options });
    } },
    clients: {
      matchAll: async () => visible ? [{ visibilityState: 'visible', postMessage: () => forwarded++ }] : [],
      openWindow: async (url) => opened.push(url),
    },
    addEventListener: (type, listener) => {
      if (!handlers.has(type)) handlers.set(type, []);
      handlers.get(type).push(listener);
    },
  };
  const context = vm.createContext({
    self, URL, AbortSignal,
    fetch: async (_url, options) => { observed.push(JSON.parse(options.body)); },
    importScripts: () => vm.runInContext(logic, context),
  });
  vm.runInContext(worker, context);
  function fire(type, attributes) {
    const pending = [];
    for (const listener of handlers.get(type)) listener({ ...attributes, waitUntil: promise => pending.push(promise) });
    return Promise.all(pending);
  }
  const payload = { data: {
    title: 'Prueba MCI', type: 'RECOVERY_SELF_TEST', recoveryRun: run,
    url: '/__browser-tests/notifications.html#self-test-' + run,
  } };
  const push = () => fire('push', { data: { json: () => payload } });
  visible = true;
  await push();
  assert.equal(forwarded, 1);
  assert.deepEqual(observed, []);
  visible = false;
  await assert.rejects(push(), /NATIVE_DISPLAY_UNAVAILABLE/);
  assert.deepEqual(observed, []);
  displayAvailable = true;
  await push();
  assert.deepEqual(observed, [{ run, stage: 'background-display' }]);
  assert.equal(shown[0].options.silent, true);
  assert.equal(shown[0].options.requireInteraction, true);
  const notification = { data: shown[0].options.data, close: () => {} };
  await fire('notificationclick', { isTrusted: false, notification });
  assert.equal(observed.length, 1);
  await fire('notificationclick', { isTrusted: true, notification });
  assert.deepEqual(observed.at(-1), { run, stage: 'native-click' });
  assert.equal(opened.at(-1), new URL(payload.data.url, self.location.origin).href);
});
