import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { projectRoot, requireSupportedNode } from './verify.mjs';

requireSupportedNode();
const npm = process.env.npm_execpath;
if (!npm) throw new Error('Ejecuta npm run preparar en la carpeta del proyecto.');

function run(program, args) {
  const result = spawnSync(program, args, {
    cwd: projectRoot, stdio: 'inherit', windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// The Drive helper verifies Git exclusions before handling private files.
// Source archives include .gitignore but omit Git's metadata.
run('git', ['--version']);
if (!existsSync(path.join(projectRoot, '.git'))) {
  console.log('Inicializando Git solo en esta copia, sin conectar un repositorio remoto.');
  run('git', ['init', '--quiet']);
}
run('git', ['check-ignore', '--quiet', 'recovery/private/example.json']);
const install = ['ci', '--prefer-offline', '--no-audit', '--no-fund', '--include=dev', '--include=optional'];
run(process.execPath, [npm, ...install]);
run(process.execPath, [npm, '--prefix', 'functions', ...install, '--ignore-scripts']);
console.log('Dependencias instaladas. Usa npm run editar para ver el sitio o npm run probar para validarlo.');
