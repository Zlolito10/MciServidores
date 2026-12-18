import assert from 'node:assert/strict';
import path from 'node:path';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { projectRoot, verifyHosting } from './verify.mjs';
import { productionProject, regularFiles, sha256 } from './lib/production-release.mjs';
import { assertPublicAssetPath } from './lib/frontend-build.mjs';
import { buildLoginModule } from './lib/login-module.mjs';
import { buildLoginWorker } from './lib/login-worker.mjs';

// This release is tied to ONE recovered live graph. Never substitute the full
// reconstructed application, a demo build, or assets from another deployment.
const root = path.resolve(projectRoot);
const baseVersion = '1756839bc79b6921';
const app = 'App-BPrQ3EPG.js';
const entry = 'index-BU_ZgoWo.js';
const css = 'index-B05fqWAG.css';
const versions = { login: '5.1.19', rollback: '5.1.20' };
const json = async name => JSON.parse(await readFile(path.join(root, name), 'utf8'));
const critical = [entry, app, 'vendor-firebase-BjYbfC3F.js', 'vendor-react-BwINE3B3.js',
  'vendor-ui-CnvYSvQL.js', 'vendor-pdf-Cf03QSry.js'];

async function baseline() {
  const { files } = await verifyHosting();
  const inventory = await json('recovered/hosting-inventory.json');
  assert.equal(sha256(JSON.stringify(inventory.map(x => [x.path, x.sha256, x.hostingUploadHash]))),
    'ee35954bc0e1e4086bdc5fe3944653d64fdc424e3aed5cce716ed1fb3bdab610', 'Unexpected Hosting inventory');
  assert.equal(files.length, 47);
  const config = await json('recovered/cloud-config/hosting-config.json');
  assert.equal(sha256(JSON.stringify(config)),
    '45e15e9f65271f3a1e490bcbd861835f070180113ba1cc238c89df03b1f445ab', 'Unexpected Hosting configuration');
  const uploads = await json('recovered/cloud-config/hosting-files.json');
  const owned = uploads.files.filter(f => !f.path.startsWith('/__/'));
  assert.equal(owned.length, files.length);
  for (const record of inventory) {
    assert.equal(record.local, 'hosting' + record.path);
    assert.ok(owned.some(f => f.path === record.path && f.hash === record.hostingUploadHash && f.status === 'ACTIVE'));
  }
  return { files, config, uploads };
}

export async function compareLiveSnapshot(audit = 'recovery/private/login-audit/hosting') {
  const { config, uploads, files } = await baseline();
  const version = await json(audit + '/live-version.json');
  assert.equal(version.name, 'sites/' + productionProject + '/versions/' + baseVersion);
  assert.equal(version.status, 'FINALIZED');
  assert.deepEqual(version.config, config, 'Live headers or routing changed');
  assert.deepEqual(await json(audit + '/files.json'), uploads, 'Live Hosting inventory changed');
  return { project: productionProject, live: baseVersion, files: files.length, reserved: uploads.files.length - files.length };
}

// The site can change between a review and a release. A hosting-only update
// replaces the complete file set. Refuse to overwrite a different publication.
export async function comparePublicFiles(request = fetch) {
  const { files } = await baseline();
  const origin = 'https://' + productionProject + '.web.app/';
  for (let i = 0; i < files.length; i += 5) {
    await Promise.all(files.slice(i, i + 5).map(async file => {
      const response = await request(new URL(file.relative, origin), {
        credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
      });
      if (response.status !== 200 || sha256(Buffer.from(await response.arrayBuffer())) !== file.sha256)
        throw new Error('Publication changed, stop and compare again: ' + file.relative);
    }));
  }
  return files.length;
}

function hostingConfig(kind, config) {
  const headers = config.headers.map(({ glob, headers }) => ({
    source: glob, headers: Object.entries(headers).map(([key, value]) => ({ key, value })),
  }));
  for (const source of ['/login', '/register', '/', '/registerSW.js', '/manifest.webmanifest',
    '/firebase-messaging-logic.js', '/service-worker-config.js']) {
    headers.push({ source, headers: [{ key: 'Cache-Control', value: 'no-cache, must-revalidate' }] });
  }
  const rewrites = config.rewrites.map(r => r.path
    ? { source: r.glob, destination: r.path }
    : { source: r.glob, function: { functionId: r.function, region: r.functionRegion } });
  return { hosting: {
    site: productionProject, public: 'dist-' + kind, headers, rewrites,
    ignore: ['**/*.map', '**/node_modules/**', '**/.git/**', '**/.env*', '**/*.private.json'],
    predeploy: ['node scripts/build-login-release.mjs --check-' + kind],
  } };
}

async function compile(temp) {
  const { files, config } = await baseline();
  const published = new Map(files.map(f => [f.relative, f.content]));
  const views = await buildLoginModule({ root, source: published.get('assets/' + app).toString() });
  const extra = new Map();
  for (const file of ['images/relieve.svg', 'fonts/manrope.woff2', 'fonts/manrope-LICENSE.txt']) {
    extra.set(path.basename(file), await readFile(path.join(root, 'frontend/public', file)));
  }
  const style = await readFile(path.join(root, 'frontend/styles/account.css'), 'utf8');
  const versionKey = sha256(JSON.stringify([baseVersion, versions.login, 'reuse-base-css', sha256(views), sha256(style),
    ...[...extra.values()].map(sha256)])).slice(0, 16);
  const prefix = 'assets/login-' + versionKey + '/';
  extra.set('account.css', style.replaceAll('/fonts/manrope.woff2', './manrope.woff2')
    .replaceAll('/images/relieve.svg', './relieve.svg'));
  const current = new Map(published);
  for (const [name, bytes] of extra) current.set(prefix + name, bytes);
  // Vite uses relative imports but also root-relative preload hints. Keep the
  // complete module graph on one URL prefix so all pages share one Auth context.
  for (const [name, bytes] of published) {
    if (!name.startsWith('assets/') || !name.endsWith('.js')) continue;
    const source = name === 'assets/' + app ? views : bytes.toString();
    const module = source.replace(/"assets\/([-\w.]+)"/g, (_, target) => {
      assert.ok(published.has('assets/' + target), 'Unknown preload target');
      // Lazy pages refer to the base stylesheet already linked by index.html.
      if (target === css) return '"assets/' + css + '"';
      assert.ok(target.endsWith('.js'), 'Unexpected non-module preload');
      return '"' + prefix + target + '"';
    });
    current.set(prefix + path.basename(name), module);
  }
  const original = published.get('index.html').toString();
  const html = original.replace('/assets/' + entry, '/' + prefix + entry)
    .replace('/assets/vendor-react-BwINE3B3.js', '/' + prefix + 'vendor-react-BwINE3B3.js')
    .replace('</head>', '<link rel="stylesheet" href="/' + prefix + 'account.css"></head>');
  assert.ok(html.includes('src="/' + prefix + entry + '"') && html.includes('/' + prefix + 'account.css'));

  const reports = {};
  for (const [kind, version] of Object.entries(versions)) {
    const destination = path.join(temp, 'dist-' + kind);
    // Keep BOTH sets of URLs on rollback: clients may still have open tabs.
    for (const [name, bytes] of current) {
      const file = path.join(destination, assertPublicAssetPath(name));
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }
    const isLogin = kind === 'login';
    await writeFile(path.join(destination, 'index.html'), isLogin ? html : original);
    await writeFile(path.join(destination, 'app-version.json'), JSON.stringify({ version }, null, 2) + '\n');
    const criticalAssets = critical.map(n => '/' + (isLogin ? prefix : 'assets/') + n);
    criticalAssets.push('/assets/' + css);
    if (isLogin) for (const n of ['account.css', 'manrope.woff2', 'relieve.svg']) criticalAssets.push('/' + prefix + n);
    const pwa = await buildLoginWorker({ root, destination, criticalAssets });
    const hashes = await fileHashes(destination);
    const changed = files.filter(f => hashes[f.relative] !== f.sha256).map(f => f.relative).sort();
    assert.deepEqual(changed, ['app-version.json', 'firebase-messaging-sw.js', ...(isLogin ? ['index.html'] : [])]);
    reports[kind] = { version, prefix, changed, publicFiles: Object.keys(hashes).length, pwa,
      sha256: sha256(JSON.stringify(hashes)) };
    await writeFile(path.join(temp, 'firebase.' + kind + '.json'), JSON.stringify(hostingConfig(kind, config), null, 2) + '\n');
  }
  return reports;
}

export async function fileHashes(dir) {
  const hashes = {};
  for (const name of await regularFiles(dir)) {
    assertPublicAssetPath(name);
    hashes[name] = sha256(await readFile(path.join(dir, name)));
  }
  return hashes;
}

export async function prepareLogin({ check, output = root } = {}) {
  const temp = await mkdtemp(path.join(root, '.dist-staging-login-'));
  try {
    const reports = await compile(temp);
    if (check) {
      assert.ok(Object.hasOwn(versions, check));
      const name = 'dist-' + check, config = 'firebase.' + check + '.json';
      const dest = path.join(output, name);
      assert.ok((await lstat(dest)).isDirectory());
      assert.ok((await lstat(path.join(output, config))).isFile());
      assert.deepEqual(await fileHashes(dest), await fileHashes(path.join(temp, name)), 'Candidate differs from verified build');
      assert.deepEqual(await jsonBytes(path.join(output, config)), await jsonBytes(path.join(temp, config)));
      return reports[check];
    }
    for (const kind of Object.keys(versions)) {
      const config = 'firebase.' + kind + '.json';
      const file = path.join(output, config);
      const exists = await lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
      if (exists) {
        assert.ok(exists.isFile());
        assert.deepEqual(await jsonBytes(file), await jsonBytes(path.join(temp, config)), 'Review local Hosting configuration before rebuilding');
      } else await rename(path.join(temp, config), file);
    }
    for (const kind of Object.keys(versions)) {
        const name = 'dist-' + kind;
        const dest = path.join(output, name);
        const stat = await lstat(dest).catch(e => { if (e.code !== 'ENOENT') throw e; });
        if (stat) {
          assert.ok(stat.isDirectory());
          // Only replace a previous generated login package.
          assert.ok((await readFile(path.join(dest, 'service-worker-config.js'), 'utf8')).includes('-login-'));
          await rename(dest, path.join(temp, 'previous-' + name));
        }
        try { await rename(path.join(temp, name), dest); }
        catch (error) {
          if (stat) await rename(path.join(temp, 'previous-' + name), dest);
          throw error;
        }
    }
    return reports;
  } finally {
    assert.ok(path.dirname(temp) === root && path.basename(temp).startsWith('.dist-staging-login-'));
    await rm(temp, { recursive: true, force: true });
  }
}

async function jsonBytes(filename) {
  return JSON.parse(await readFile(filename, 'utf8'));
}

if (import.meta.main) {
  const [option, ...rest] = process.argv.slice(2);
  assert.ok(!rest.length && [undefined, '--check-login', '--check-rollback', '--compare-live'].includes(option));
  if (option === '--compare-live') console.log({ ...await compareLiveSnapshot(), matchingPublicFiles: await comparePublicFiles() });
  else {
    const check = option?.slice('--check-'.length);
    if (check && process.env.GCLOUD_PROJECT) {
      assert.equal(process.env.GCLOUD_PROJECT, productionProject);
      if (check === 'login') {
        await compareLiveSnapshot();
        await comparePublicFiles();
      }
    }
    console.log(await prepareLogin({ check }));
  }
}
