// Run only in a private, unrecorded terminal after verifying the account owner.
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';

const projectId = 'mcimachala-servidor';
const require = createRequire(new URL('../functions/package.json', import.meta.url));

export function requirePrivateTerminal({ argv, stdin, stdout, stderr, env }) {
  if (argv.length !== 2 || !stdin.isTTY || !stdout.isTTY || !stderr.isTTY ||
      env.TERM === 'dumb' || env.FIREBASE_AUTH_EMULATOR_HOST || env.FUNCTIONS_EMULATOR ||
      env.NODE_DEBUG || env.GOOGLE_SDK_NODE_LOGGING) {
    throw new Error('PRIVATE_TERMINAL_REQUIRED');
  }
}

function extractCode(link) {
  const url = URL.parse(link);
  if (!url || !['https://' + projectId + '.firebaseapp.com', 'https://' + projectId + '.web.app'].includes(url.origin) ||
      url.pathname !== '/__/auth/action' || url.username || url.password ||
      url.searchParams.getAll('mode').length !== 1 || url.searchParams.get('mode') !== 'resetPassword' ||
      url.searchParams.getAll('oobCode').length !== 1) {
    throw new Error('INVALID_RESET_LINK');
  }
  const code = url.searchParams.get('oobCode');
  if (!/^[A-Za-z0-9_-]{20,256}$/.test(code)) throw new Error('INVALID_RESET_CODE');
  return code;
}

export async function requestLoginCode(ask, openAuth, signal) {
  const username = (await ask('Usuario de MCI Machala: ')).trim().toLowerCase();
  if (!username || username.length > 128 || /[\s@\p{Cc}\p{Cf}]/u.test(username)) {
    throw new Error('INVALID_USERNAME');
  }
  const confirmation = await ask(
    'Confirma personalmente la identidad del titular y su usuario por un medio conocido.\n' +
    'Si ya lo hiciste, repite su usuario para emitir el código. Pulsa Entrar para cancelar: ',
  );
  if (confirmation.trim().toLowerCase() !== username) throw new Error('CANCELLED');
  signal?.throwIfAborted();
  const email = username + '@church.app';
  const auth = openAuth(projectId);
  try {
    const user = await auth.getUserByEmail(email);
    if (user.disabled !== false || user.email?.toLowerCase() !== email ||
        !user.providerData?.some(provider => provider.providerId === 'password')) {
      throw new Error('INELIGIBLE_ACCOUNT');
    }
    signal?.throwIfAborted();
    return extractCode(await auth.generatePasswordResetLink(email));
  } catch {
    // SDK errors can contain identifiers and links. Never emit the raw error.
    throw new Error('ISSUE_FAILED');
  }
}

async function main() {
  requirePrivateTerminal(process);
  const { applicationDefault, deleteApp, initializeApp } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const output = process.stderr;
  const terminal = createInterface({ input: process.stdin, output, historySize: 0 });
  const stop = new AbortController();
  const cancel = () => stop.abort();
  terminal.on('SIGINT', cancel);
  terminal.once('close', cancel);
  process.once('SIGTERM', cancel);
  let app;
  try {
    const code = await requestLoginCode(
      prompt => terminal.question(prompt, { signal: stop.signal }),
      id => {
        app = initializeApp({ projectId: id, credential: applicationDefault() });
        return getAuth(app);
      },
      stop.signal,
    );
    stop.signal.throwIfAborted();
    // Keep the code off the normal terminal scrollback and all redirected streams.
    const clear = () => output.write('\x1b[2J\x1b[H\x1b[?1049l');
    process.once('exit', clear);
    try {
      output.write('\x1b[?1049h\x1b[2J\x1b[HEntrega este código de un solo uso únicamente al titular.\n\n' + code + '\n\n');
      await terminal.question('Pulsa Entrar para ocultarlo. Se ocultará en 60 segundos.', {
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(60_000)]),
      }).catch(() => {});
    } finally {
      clear();
      process.off('exit', clear);
    }
  } finally {
    terminal.close();
    process.off('SIGTERM', cancel);
    if (app) await deleteApp(app);
  }
}

if (import.meta.main) {
  main().catch(() => {
    if (process.stderr.isTTY) process.stderr.write(
      'Operación interrumpida. Comprueba la cuenta, los permisos de Firebase y la terminal privada sin redirecciones.\n',
    );
    process.exitCode = 1;
  });
}
