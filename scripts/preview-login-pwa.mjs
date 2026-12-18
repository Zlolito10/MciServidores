// Dedicated loopback origin for the two verified login builds. The diagnostics
// page lives only on this server and is never copied into Hosting.
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { projectRoot } from './verify.mjs';
import { prepareLogin } from './build-login-release.mjs';
import { createSiteServer } from './serve.mjs';

const page = '<!doctype html><html lang="es"><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>MCI · Revisión de PWA</title>' +
  '<main><h1>Actualización de MCI</h1><p id="version" role="status">Consultando la PWA…</p>' +
  '<button id="update">Buscar actualización</button> <button id="check">Comprobar versión</button> ' +
  '<a href="/login">Ver acceso</a></main><script src="/__/revision.js"></script></html>';
const diagnostics = String.raw`
const statusLine = document.getElementById("version");
async function inspect(update = false) {
  try {
    const version = (await (await fetch("/app-version.json", {cache:"no-store"})).json()).version;
    const registration = await navigator.serviceWorker.getRegistration("/");
    if (update && registration) await registration.update();
    const worker = registration?.active;
    if (!worker) {
      statusLine.textContent = "Servidor " + version + " · Sin worker activo";
      return;
    }
    const channel = new MessageChannel();
    const reply = new Promise(resolve => {
      channel.port1.onmessage = event => resolve(event.data.version);
      setTimeout(() => resolve("sin respuesta"), 3000);
    });
    worker.postMessage({type:"GET_VERSION"}, [channel.port2]);
    const active = await reply;
    const cache = "mci-login-static-" + active;
    const items = await caches.has(cache) ? (await (await caches.open(cache)).keys()).length : 0;
    statusLine.textContent = "Servidor " + version + " · Worker " + active + " · Archivos locales " + items +
      (navigator.serviceWorker.controller ? " · Control activo" : " · Sin control");
  } catch { statusLine.textContent = "No se pudo comprobar la PWA"; }
}
document.getElementById("update").onclick = () => inspect(true);
document.getElementById("check").onclick = () => inspect();
navigator.serviceWorker.addEventListener("controllerchange", () => inspect());
inspect();
`;

export async function loginReviewServer() {
  const sites = {};
  for (const check of ['login', 'rollback']) {
    await prepareLogin({ check });
    sites[check] = await createSiteServer({
      root: path.join(projectRoot, 'dist-' + check), firebaseReview: true, pwaReview: true,
    });
  }
  return http.createServer(async (req, res) => {
    try {
      if (req.headers.host !== '127.0.0.1:' + req.socket.localPort) return res.writeHead(403).end();
      if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
      const selector = path.join(projectRoot, 'recovery/private/login-audit/preview.txt');
      const kind = await readFile(selector, 'utf8').then(text => text.trim()).catch(e => {
        if (e.code === 'ENOENT') return 'login';
        throw e;
      });
      if (!Object.hasOwn(sites, kind)) return res.writeHead(503).end();
      if (req.url === '/__/revision' || req.url === '/__/revision.js') {
        const html = req.url === '/__/revision';
        res.writeHead(200, { 'Cache-Control': 'no-store',
          'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
          'Content-Type': (html ? 'text/html' : 'text/javascript') + '; charset=utf-8' });
        return res.end(html ? page : diagnostics);
      }
      sites[kind].emit('request', req, res);
    } catch { res.writeHead(503).end(); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await loginReviewServer();
  server.listen(5241, '127.0.0.1', () => console.log('Read-only MCI PWA preview at http://127.0.0.1:5241/login'));
}
