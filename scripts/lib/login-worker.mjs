import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertPublicAssetPath } from './frontend-build.mjs';

const shell = ['/index.html', '/registerSW.js', '/manifest.webmanifest', '/mci-logo.png', '/mci-logo-pagina.png'];
const publicDirectories = new Set(['assets', 'app', 'fonts', 'images']);
const staticExtension = /\.(?:js|css|png|svg|webmanifest|woff2)$/;

// Reuse the tested push, navigation and cache policy without changing the full
// reconstruction's worker. Fail the build if its expected extension points move.
function loginWorker(source) {
  const extensions = [
    ['mci-recovery-static-', 'mci-login-static-'],
    // Hosting applies a one-hour cache to rewritten navigation routes such
    // as /login. Ask for validation even if the old response is still fresh.
    ['try { return await fetch(request); }', "try { return await fetch(request, { cache: 'no-cache' }); }"],
    ['js|css|png|svg|webmanifest', 'js|css|png|svg|webmanifest|woff2'],
    ['const mime=asset.endsWith', String.raw`const mime=asset.endsWith('.woff2')?/^(?:font\/woff2|application\/(?:font-woff2|octet-stream))\b/i:
    asset.endsWith`],
  ];
  for (const [from, to] of extensions) {
    if (!source.includes(from)) throw new Error('Unexpected worker template: ' + from);
    source = source.replaceAll(from, to);
  }
  return source;
}

/** Build into a fresh, private staging directory with the published files already copied. */
export async function buildLoginWorker({ root, destination, criticalAssets }) {
  if (![root, destination].every(p => path.isAbsolute(p)) || !Array.isArray(criticalAssets))
    throw new Error('Expected absolute build paths and a critical asset list');
  const target = path.resolve(destination);
  const snapshot = path.resolve(root, 'recovered', 'hosting');
  if (target === snapshot || target.startsWith(snapshot + path.sep) || !(await lstat(target)).isDirectory())
    throw new Error('Refusing to modify the recovered snapshot or a non-directory');

  const files = new Map();
  async function collect(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Links are not permitted in the login package');
      const name = prefix + entry.name;
      if (entry.isDirectory()) {
        if (prefix || publicDirectories.has(name)) await collect(path.join(directory, entry.name), name + '/');
      } else if (entry.isFile() && (shell.includes('/' + name) || (prefix && staticExtension.test(name)))) {
        assertPublicAssetPath(name);
        if (!/^[\w./-]+$/.test(name)) throw new Error('Unexpected public asset name');
        files.set('/' + name, path.join(directory, entry.name));
      }
    }
  }
  await collect(target);
  const assets = [...files.keys()].sort();
  const precache = [...new Set(['/index.html', ...shell.filter(name => files.has(name)), ...criticalAssets])].sort();
  if (precache.some(name => !files.has(name))) throw new Error('Missing or non-public login asset');
  const { version: release } = JSON.parse(await readFile(path.join(target, 'app-version.json'), 'utf8'));
  if (typeof release !== 'string' || !/^[\w.+-]{1,96}$/.test(release)) throw new Error('Invalid app-version.json');
  const publicDir = path.join(root, 'frontend', 'public');
  const logic = await readFile(path.join(publicDir, 'firebase-messaging-logic.js'));
  const template = loginWorker(await readFile(path.join(publicDir, 'firebase-messaging-sw.js'), 'utf8'));
  const digest = createHash('sha256').update(template).update(logic).update(JSON.stringify({ assets, precache }));
  let precacheUncompressedBytes = 0;
  for (const asset of assets) {
    const bytes = await readFile(files.get(asset));
    digest.update(createHash('sha256').update(bytes).digest());
    if (precache.includes(asset)) precacheUncompressedBytes += bytes.length;
  }
  const version = release + '-login-' + digest.digest('hex').slice(0, 16);
  const config = 'self.__MCI_SW_CONFIG__ = ' + JSON.stringify({ version, assets, precache }) + ';\n';
  // Existing installations sometimes cache importScripts. Change the top-level
  // script bytes as well and refuse a mismatched config during a release switch.
  const imports = "importScripts('/service-worker-config.js', '/firebase-messaging-logic.js');";
  const hook = 'const settings = self.__MCI_SW_CONFIG__;';
  if (!template.includes(hook) || !template.includes(imports)) throw new Error('Missing worker configuration hook');
  const query = '?v=' + encodeURIComponent(version);
  const worker = template
    .replace(imports, `importScripts('/service-worker-config.js${query}', '/firebase-messaging-logic.js${query}');`)
    .replace(hook, hook + '\nif (settings.version !== ' +
      JSON.stringify(version) + ') throw new Error("Inconsistent login release");');
  await writeFile(path.join(target, 'service-worker-config.js'), config);
  await writeFile(path.join(target, 'firebase-messaging-logic.js'), logic);
  await writeFile(path.join(target, 'firebase-messaging-sw.js'), worker);
  return { version, assets: assets.length, precacheAssets: precache.length, precacheUncompressedBytes };
}
