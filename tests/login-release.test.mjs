import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { parse } from 'acorn';
import { projectRoot, verifyHosting } from '../scripts/verify.mjs';
import { fileHashes, prepareLogin, comparePublicFiles } from '../scripts/build-login-release.mjs';
import { createSiteServer } from '../scripts/serve.mjs';

const output = await mkdtemp(path.join(tmpdir(), 'mci-login-verify-'));
const read = name => readFile(path.join(output, name), 'utf8');
const { files } = await verifyHosting();
let reports;
before(async () => { reports = await prepareLogin({ output }); });
after(async () => {
  assert.equal(path.dirname(output), path.resolve(tmpdir()));
  assert.match(path.basename(output), /^mci-login-verify-[\w-]+$/);
  await rm(output, { recursive: true, force: true });
});

test('both Hosting packages preserve published files and activate only the specified graph', async () => {
  for (const kind of ['login', 'rollback']) {
    const dir = 'dist-' + kind;
    const hashes = await fileHashes(path.join(output, dir));
    const changed = files.filter(f => hashes[f.relative] !== f.sha256).map(f => f.relative).sort();
    const expected = ['app-version.json', 'firebase-messaging-sw.js'];
    if (kind === 'login') expected.push('index.html');
    assert.deepEqual(changed, expected);
    const { prefix, version, pwa } = reports[kind];
    for (const name of Object.keys(hashes)) {
      assert.ok(files.some(f => f.relative === name) || name.startsWith(prefix) ||
        ['service-worker-config.js', 'firebase-messaging-logic.js'].includes(name), name);
      assert.doesNotMatch(name, /(?:\.map|\.env|private|fixture|node_modules|__\/|\.jsx|\.tsx)/);
    }
    const config = JSON.parse((await read(dir + '/service-worker-config.js'))
      .replace('self.__MCI_SW_CONFIG__ = ', '').trim().slice(0, -1));
    const html = await read(dir + '/index.html');
    const prefixInUse = kind === 'login' ? prefix : 'assets/';
    assert.ok(html.includes('src="/' + prefixInUse + 'index-BU_ZgoWo.js"'));
    assert.equal(html.includes('account.css'), kind === 'login');
    assert.equal(config.version, pwa.version);
    assert.ok(config.version.startsWith(version + '-login-'));
    assert.ok(config.precache.includes('/' + prefixInUse + 'App-BPrQ3EPG.js'));
    assert.ok(config.precache.every(url => Object.hasOwn(hashes, url.slice(1))));
    assert.equal(config.precache.some(url => url.endsWith('manrope.woff2')), kind === 'login');
  }
  assert.notEqual(reports.login.pwa.version, reports.rollback.pwa.version);
});

test('read-only baseline check refuses a different production release', async () => {
  const byPath = new Map(files.map(f => ['/' + f.relative, f.content]));
  const fetchFile = (url, options) => {
    assert.equal(url.origin, 'https://mcimachala-servidor.web.app');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.ok(byPath.has(url.pathname));
    return new Response(byPath.get(url.pathname));
  };
  assert.equal(await comparePublicFiles(fetchFile), 47);
  byPath.set('/app-version.json', '{}');
  await assert.rejects(comparePublicFiles(fetchFile), /Publication changed/);
});

test('unchanged modules keep their original code and all preload and import targets resolve together', async () => {
  const { prefix } = reports.login;
  const names = files.filter(f => /^assets\/.*\.js$/.test(f.relative));
  assert.equal(names.length, 35);
  let preloadCount = 0;
  for (const { relative, content } of names) {
    const name = path.basename(relative);
    const text = await read('dist-login/' + prefix + name);
    if (name !== 'App-BPrQ3EPG.js') assert.equal(text.replaceAll('"' + prefix, '"assets/'), content.toString());
    const tree = parse(text, { sourceType: 'module', ecmaVersion: 'latest' });
    for (const node of tree.body.filter(n => n.source)) {
      assert.ok(node.source.value.startsWith('./'));
      assert.ok(names.some(f => f.relative === 'assets/' + node.source.value.slice(2)));
    }
    for (const [, target] of text.matchAll(/import\("([^"]+)"\)/g)) {
      assert.ok(target.startsWith('./'));
      assert.ok(names.some(f => f.relative === 'assets/' + target.slice(2)));
    }
    for (const [, preload] of text.matchAll(/"(assets\/[-\w./]+)"/g)) {
      preloadCount++;
      if (preload === 'assets/index-B05fqWAG.css') continue;
      assert.ok(preload.startsWith(prefix));
      assert.ok(names.some(f => f.relative === 'assets/' + preload.slice(prefix.length)));
    }
  }
  assert.equal(preloadCount, 40);
});

test('only Hosting is targeted and live backend routes, headers and revalidation are retained', async () => {
  const live = JSON.parse(await readFile(path.join(projectRoot, 'recovered/cloud-config/hosting-config.json')));
  for (const kind of ['login', 'rollback']) {
    const name = 'firebase.' + kind + '.json';
    const config = JSON.parse(await read(name));
    assert.deepEqual(config, JSON.parse(await readFile(path.join(projectRoot, name))));
    assert.deepEqual(Object.keys(config), ['hosting']);
    const { hosting } = config;
    assert.equal(hosting.site, 'mcimachala-servidor');
    assert.equal(hosting.public, 'dist-' + kind);
    assert.deepEqual(hosting.predeploy, ['node scripts/build-login-release.mjs --check-' + kind]);
    assert.deepEqual(hostingRoutes(hosting), live.rewrites);
    for (const { glob, headers } of live.headers) {
      const match = hosting.headers.find(h => h.source === glob);
      assert.deepEqual(Object.fromEntries(match.headers.map(({key, value}) => [key, value])), headers);
    }
    for (const source of ['/login', '/register', '/firebase-messaging-sw.js', '/firebase-messaging-logic.js',
      '/service-worker-config.js', '/app-version.json', '/manifest.webmanifest']) {
      assert.match(hosting.headers.find(h => h.source === source).headers[0].value, /no-cache/);
    }
  }
});

function hostingRoutes(hosting) {
  return hosting.rewrites.map(r => r.function
    ? { glob: r.source, functionRegion: r.function.region, function: r.function.functionId }
    : { glob: r.source, path: r.destination });
}

test('candidate verification rejects unlisted files or edits even with a valid release ID', async () => {
  const params = { output, check: 'login' };
  assert.deepEqual(await prepareLogin(params), reports.login);
  const extra = path.join(output, 'dist-login', 'extra.js');
  await writeFile(extra, 'void 0');
  await assert.rejects(prepareLogin(params), /Candidate differs/);
  await rm(extra);
  const html = await read('dist-login/index.html');
  await writeFile(path.join(output, 'dist-login/index.html'), html + ' ');
  await assert.rejects(prepareLogin(params), /Candidate differs/);
  await writeFile(path.join(output, 'dist-login/index.html'), html);
});

test('PWA preview admits local scripts and rejects writes, external connections and custom API proxies', async t => {
  await assert.rejects(createSiteServer({ pwaReview: true }), /read-only/);
  await assert.rejects(createSiteServer({ pwaReview: true, firebaseReview: true, apiOrigin: 'https://example.org' }), /custom/);
  const server = await createSiteServer({ root: path.join(output, 'dist-login'), pwaReview: true, firebaseReview: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(base + '/login', { headers: { Accept: 'text/html' } });
  const policy = response.headers.get('Content-Security-Policy');
  assert.match(policy, /worker-src 'self'/);
  assert.match(policy, /connect-src 'self'/);
  assert.match(policy, /form-action 'none'/);
  assert.equal((await fetch(base + '/api/me', { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + '/api/users')).status, 404);
  for (const resource of ['firebase-messaging-sw.js', 'firebase-messaging-logic.js', 'service-worker-config.js']) {
    const script = await fetch(base + '/' + resource + '?v=1');
    assert.match(script.headers.get('Content-Type'), /javascript/);
    assert.match(script.headers.get('Cache-Control'), /no-cache/);
  }
});
