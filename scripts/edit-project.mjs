import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import path from 'node:path';
import { createSiteServer } from './serve.mjs';
import { projectRoot, requireSupportedNode } from './verify.mjs';

requireSupportedNode();
const directory = 'dist-edicion';
const host = '127.0.0.1';
const port = 5250;
let server;
let building = false;
let pending = false;
let timer;
let stopped = false;
const watcher = watch(path.join(projectRoot, 'frontend'), { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(rebuild, 200);
});

function stop(error) {
  stopped = true;
  clearTimeout(timer);
  watcher.close();
  server?.close();
  server?.closeAllConnections();
  if (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
watcher.on('error', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop());

function rebuild() {
  if (stopped) return;
  if (building) {
    pending = true;
    return;
  }
  building = true;
  const child = spawn(process.execPath, [
    'scripts/build-frontend.mjs', '--production-services', '--out-dir', directory,
  ], { cwd: projectRoot, stdio: 'inherit', windowsHide: true });
  child.once('error', stop);
  child.once('close', async code => {
    if (stopped) return;
    if (code !== 0) {
      console.error('Corrige el error y vuelve a guardar para reintentar.');
    } else if (!server) {
      try {
        server = await createSiteServer({
          root: path.join(projectRoot, directory),
          firebaseReview: true,
        });
      } catch (error) {
        return stop(error);
      }
      if (stopped) return;
      server.on('error', stop);
      server.listen(port, host, () => {
        console.log('Vista de solo lectura en http://' + host + ':' + port + '/login');
        console.log('Guarda tus cambios en frontend/ y actualiza el navegador. Ctrl+C para salir.');
      });
    } else {
      console.log('Listo. Actualiza el navegador para ver los cambios.');
    }
    building = false;
    if (pending) {
      pending = false;
      rebuild();
    }
  });
}
rebuild();
