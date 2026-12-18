import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { buildLoginWorker } from '../scripts/lib/login-worker.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'https://test.invalid';
const entry = '/assets/login-digest/index.js';
const font = '/assets/login-digest/manrope.woff2';
const lazy = '/assets/login-digest/report.js';
const criticalAssets = [entry, font, '/assets/login-digest/account.css', '/mci-logo-pagina.png'];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

async function prepare(t) {
  const temp = path.resolve(tmpdir());
  const destination = await mkdtemp(path.join(temp, 'mci-login-pwa-'));
  t.after(async () => {
    assert.equal(path.dirname(destination), temp);
    assert.match(path.basename(destination), /^mci-login-pwa-[\w-]+$/);
    await rm(destination, { recursive: true, force: true });
  });
  const set = (name, data) => writeFile(path.join(destination, name), data);
  const read = name => readFile(path.join(destination, name), 'utf8');
  const build = (assets = criticalAssets) => buildLoginWorker({ root, destination, criticalAssets: assets });
  await mkdir(path.join(destination, 'assets', 'login-digest'), { recursive: true });
  await mkdir(path.join(destination, 'api'));
  await Promise.all([...criticalAssets, lazy, '/assets/original.js', '/manifest.webmanifest', '/registerSW.js',
    '/api/user.js', '/ignored.js', '/assets/source.js.map'].map(name => set(name, name)));
  await set('/index.html', '<main>public</main>');
  await set('/app-version.json', '{"version":"5.1.19"}');
  return { set, read, build };
}

async function load(fixture, { badAsset, oldConfig } = {}) {
  const { version } = await fixture.build();
  const worker = await fixture.read('firebase-messaging-sw.js');
  const scripts = new Map([
    ['/service-worker-config.js', oldConfig || await fixture.read('service-worker-config.js')],
    ['/firebase-messaging-logic.js', await fixture.read('firebase-messaging-logic.js')],
  ]);
  const listeners = {}, messages = [], deleted = [], requests = [], stored = new Map();
  const self = {
    location: { origin },
    addEventListener(name, listener) { listeners[name] = listener; },
    async skipWaiting() { messages.push('skip'); },
    clients: {
      async claim() { messages.push('claim'); },
      async matchAll() { return [{ postMessage: data => messages.push(data.type + ':' + data.version) }]; },
    },
  };
  const cacheName = 'mci-login-static-' + version;
  const caches = {
    async keys() { return ['static-resources', 'workbox-v2', 'mci-recovery-static-old', 'mci-login-static-old', cacheName]; },
    async delete(key) { deleted.push(key); },
    async open(key) {
      assert.equal(key, cacheName);
      return {
        async put(asset, response) { stored.set(asset, response); },
        async match(asset) { return stored.get(asset)?.clone(); },
      };
    },
  };
  const context = vm.createContext({
    self, URL, Request, Response, caches,
    importScripts(...imports) {
      for (const url of imports) {
        const parsed = new URL(url, origin);
        assert.equal(parsed.origin, origin);
        assert.equal(parsed.searchParams.get('v'), version);
        vm.runInContext(scripts.get(parsed.pathname), context);
      }
    },
    async fetch(request, options) {
      requests.push({ request, options });
      const route = new URL(request.url).pathname;
      if (request.mode === 'navigate') {
        if (request.offline) throw new Error('offline');
        return new Response('live HTML');
      }
      return new Response(await fixture.read(route), {
        headers: {
          'Content-Type': mime[path.extname(route)],
          'Cache-Control': route === badAsset ? 'private' :
            route === '/index.html' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600',
        },
      });
    },
  });
  vm.runInContext(worker, context);
  async function fire(type, data = {}) {
    let pending;
    const wait = promise => { pending = promise; };
    listeners[type]({ ...data, respondWith: wait, waitUntil: wait });
    return pending;
  }
  const fetchRoute = (route, extra) => fire('fetch', {
    request: { url: new URL(route, origin).href, method: 'GET', mode: 'cors', ...extra },
  });
  return { version, listeners, stored, messages, requests, deleted, fire, fetchRoute, settings: self.__MCI_SW_CONFIG__ };
}

test('login packages keep a deterministic version and reject mixed releases during rollback', async t => {
  const fixture = await prepare(t);
  const first = await fixture.build();
  assert.equal((await fixture.build()).version, first.version);
  const oldConfig = await fixture.read('service-worker-config.js');
  const oldWorker = await fixture.read('firebase-messaging-sw.js');
  await fixture.set(font, 'new font bytes');
  const second = await fixture.build();
  assert.notEqual(second.version, first.version);
  assert.notEqual(await fixture.read('firebase-messaging-sw.js'), oldWorker);
  await assert.rejects(load(fixture, { oldConfig }), /Inconsistent login release/);
  await fixture.set('/app-version.json', '{"version":"5.1.18-rollback"}');
  assert.match((await fixture.build()).version, /^5\.1\.18-rollback-login-/);
  assert.equal(await fixture.read('/assets/original.js'), '/assets/original.js');
});

test('only explicit public assets can be added to the anonymous login shell', async t => {
  const fixture = await prepare(t);
  for (const bad of ['/api/user.js', '/ignored.js', '/assets/source.js.map', '/app-version.json',
    '/assets/absent.js', '/assets/../api/user.js', '/assets/original.js?user=1', '//elsewhere.invalid/code.js']) {
    await assert.rejects(fixture.build([bad]), /Missing or non-public/);
  }
  await fixture.set('/app-version.json', '{"version":""}');
  await assert.rejects(fixture.build(), /Invalid app-version/);
});

test('existing PWA gets FCM, version protocol and activation only after anonymous precache', async t => {
  const fixture = await prepare(t);
  const x = await load(fixture);
  for (const name of ['push', 'notificationclick']) assert.equal(typeof x.listeners[name], 'function');
  await x.fire('install');
  for (const route of [...criticalAssets, '/index.html', '/registerSW.js', '/manifest.webmanifest']) {
    assert.ok(x.stored.has(route), route);
  }
  assert.equal(x.stored.has(lazy), false);
  assert.ok(x.settings.assets.includes(lazy));
  for (const { request } of x.requests) {
    assert.equal(request.credentials, 'omit');
    assert.equal(request.cache, 'reload');
    assert.equal(request.redirect, 'error');
  }
  await x.fire('activate');
  assert.deepEqual(x.messages, ['skip', 'claim', 'SW_UPDATED:' + x.version]);
  assert.deepEqual(x.deleted, ['mci-login-static-old']);
  let reply;
  await x.fire('message', { data: { type: 'GET_VERSION' }, ports: [{ postMessage: value => { reply = value.version; } }] });
  assert.equal(reply, x.version);
  await x.fire('message', { data: { type: 'SKIP_WAITING' } });
  assert.equal(x.messages.at(-1), 'skip');
});

test('a private precache response cannot trigger activation or delete previous caches', async t => {
  const x = await load(await prepare(t), { badAsset: entry });
  await assert.rejects(x.fire('install'), /Uncacheable public asset/);
  assert.ok(!x.stored.has(entry));
  assert.deepEqual(x.deleted, []);
  assert.deepEqual(x.messages, []);
});

test('navigations revalidate cached Hosting rewrites, retain offline shell and bypass private endpoints', async t => {
  const x = await load(await prepare(t));
  await x.fire('install');
  for (const route of ['/login', '/register', '/dashboard/events']) {
    assert.equal(await (await x.fetchRoute(route, { mode: 'navigate' })).text(), 'live HTML');
    assert.equal(x.requests.at(-1).options.cache, 'no-cache');
    assert.equal(await (await x.fetchRoute(route, { mode: 'navigate', offline: true })).text(), '<main>public</main>');
    assert.ok(!x.stored.has(route));
  }
  const count = x.requests.length;
  for (const route of ['/api/me', '/comments/one', '/__/auth/handler', '/app-version.json', 'https://remote.invalid/']) {
    assert.equal(await x.fetchRoute(route, { mode: 'navigate' }), undefined);
  }
  assert.equal(await x.fetchRoute(entry + '?id=1'), undefined);
  assert.equal(await x.fetchRoute(entry, { method: 'POST' }), undefined);
  assert.equal(await (await x.fetchRoute(font)).text(), font);
  assert.equal(x.requests.length, count);
  assert.equal(await (await x.fetchRoute(lazy)).text(), lazy);
  assert.equal(x.requests.at(-1).request.credentials, 'omit');
  assert.ok(x.stored.has(lazy));
});
