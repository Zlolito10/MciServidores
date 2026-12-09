/** Single-device FCM fixture on loopback. No application data or deployed assets change. */
import { createRequire } from 'node:module';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createSiteServer } from './serve.mjs';

const project = 'mcimachala-servidor';
const privateRoot = fileURLToPath(new URL('../recovery/private/', import.meta.url));
const stages = new Set(['background-display', 'native-click', 'destination-opened']);

function json(response, status, data) {
  if (response.destroyed || response.writableEnded) return;
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(data));
}

function matchesNonce(value, nonce) {
  const actual = Buffer.from(String(value ?? ''));
  const expected = Buffer.from(nonce);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 8192) return null;
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export async function createNotificationTestServer({ port, delayMs, deliver, saveReport, root }) {
  const nonce = randomUUID();
  const run = randomUUID();
  let used = false;
  let reportWrite = Promise.resolve();
  const report = {
    project,
    startedAt: new Date().toISOString(),
    target: 'one explicitly consenting browser on this loopback fixture',
    productionDeployments: 0,
    firestoreWrites: 0,
    deliveryRequests: 0,
    browserObservations: {},
  };
  function persist() {
    const snapshot = JSON.stringify(report, null, 2) + '\n';
    reportWrite = reportWrite.catch(() => {}).then(() => saveReport(snapshot));
    return reportWrite;
  }

  const server = await createSiteServer({ root });
  const serveStatic = server.listeners('request')[0];
  server.removeAllListeners('request');
  async function handle(request, response) {
    const host = '127.0.0.1:' + (port || server.address().port);
    const origin = 'http://' + host;
    const route = (request.url || '').split('?')[0];
    if (request.headers.host !== host || request.headers['sec-fetch-site'] === 'cross-site') {
      return json(response, 403, { error: 'LOCAL_ORIGIN_REQUIRED' });
    }
    if (route === '/__browser-tests/fcm-session' && request.method === 'GET') {
      return json(response, 200, {
        nonce,
        deliveryAlreadyRequested: used,
        delayMs,
        serverAccepted: report.serverAccepted ?? null,
        browserObservations: report.browserObservations,
      });
    }
    if (!['/__browser-tests/fcm-self-test', '/__browser-tests/fcm-observation'].includes(route)) {
      return serveStatic.call(server, request, response);
    }
    if (request.method !== 'POST' || request.headers.origin !== origin ||
        !/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
      return json(response, 403, { error: 'EXPLICIT_LOCAL_REQUEST_REQUIRED' });
    }

    const input = await readJson(request);
    if (!input) return json(response, 400, { error: 'INVALID_REQUEST' });

    if (route === '/__browser-tests/fcm-observation') {
      if (!used || !matchesNonce(input.run, run) || !stages.has(input.stage)) {
        return json(response, 403, { error: 'INVALID_OBSERVATION' });
      }
      if (!report.browserObservations[input.stage]) {
        report.browserObservations[input.stage] = new Date().toISOString();
        await persist();
      }
      return json(response, 200, { recorded: true });
    }

    if (!matchesNonce(request.headers['x-mci-test-nonce'], nonce)) {
      return json(response, 403, { error: 'EXPLICIT_LOCAL_REQUEST_REQUIRED' });
    }
    if (input.consent !== true || typeof input.token !== 'string' ||
        input.token.length < 20 || input.token.length > 4096) {
      return json(response, 400, { error: 'EXPLICIT_DEVICE_TOKEN_REQUIRED' });
    }
    // Claim after the asynchronous body read so parallel requests cannot send twice.
    if (used) return json(response, 409, { error: 'SINGLE_DEVICE_TEST_ALREADY_REQUESTED' });
    used = true;
    report.deliveryRequests = 1;
    report.requestedAt = new Date().toISOString();
    report.deliveryDelayMs = delayMs;
    let result;
    try {
      if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
      result = await deliver({ token: input.token, run });
    } catch {
      result = { serverAccepted: false, errorStatus: 'FCM_REQUEST_FAILED' };
    } finally {
      input.token = null;
    }
    Object.assign(report, result);
    await persist();
    return json(response, result.serverAccepted ? 200 : 502, result);
  }
  server.on('request', (request, response) => {
    handle(request, response).catch(() => json(response, 500, { error: 'LOCAL_FIXTURE_ERROR' }));
  });
  return server;
}

async function main() {
  const { values } = parseArgs({ options: {
    port: { type: 'string', default: '5182' },
    account: { type: 'string' },
    'firebase-cli': { type: 'string' },
    'delay-ms': { type: 'string', default: '15000' },
  } });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('INVALID_LOCAL_PORT');
  const delayMs = Number(values['delay-ms']);
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 15000) throw Error('INVALID_DELIVERY_DELAY');
  const cli = values['firebase-cli'] || process.env.FIREBASE_TOOLS_PATH;
  if (!values.account || !cli) {
    throw Error('Pass --account and --firebase-cli (or FIREBASE_TOOLS_PATH) for the existing authorized CLI session.');
  }
  const require = createRequire(import.meta.url);
  const library = path.dirname(path.dirname(path.resolve(cli)));
  require(path.join(library, 'logger.js')).logger.silent = true;
  const auth = require(path.join(library, 'auth.js'));
  const account = auth.getAllAccounts().find(value => value.user?.email === values.account);
  if (!account?.tokens?.refresh_token) throw Error('EXISTING_CLI_ACCOUNT_UNAVAILABLE');

  async function deliver({ token, run }) {
    const credential = await auth.getAccessToken(account.tokens.refresh_token, [
      'email',
      'openid',
      'https://www.googleapis.com/auth/cloudplatformprojects.readonly',
      'https://www.googleapis.com/auth/cloud-platform',
      'https://www.googleapis.com/auth/firebase',
    ]);
    const response = await fetch('https://fcm.googleapis.com/v1/projects/' + project + '/messages:send', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + credential.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        token,
        data: {
          title: 'Prueba MCI en este navegador',
          body: 'Aviso sintético solicitado desde la fixture local.',
          url: '/__browser-tests/notifications.html#self-test-' + run,
          type: 'RECOVERY_SELF_TEST',
          recoveryRun: run,
        },
        webpush: { headers: { TTL: '60' } },
      } }),
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
    });
    const data = await response.json();
    const fcmErrorCode = data.error?.details?.find(
      detail => detail['@type'] === 'type.googleapis.com/google.firebase.fcm.v1.FcmError',
    )?.errorCode ?? null;
    return {
      httpStatus: response.status,
      serverAccepted: response.ok,
      errorStatus: data.error?.status ?? null,
      fcmErrorCode,
    };
  }

  const server = await createNotificationTestServer({
    port,
    delayMs,
    deliver,
    root: path.join(privateRoot, 'fcm-fixture'),
    async saveReport(snapshot) {
      await mkdir(privateRoot, { recursive: true });
      await writeFile(path.join(privateRoot, 'fcm-device-self-test.json'), snapshot);
    },
  });
  server.listen(port, '127.0.0.1', () => {
    console.log('Local single-device FCM fixture: http://127.0.0.1:' + port + '/__browser-tests/notifications.html');
  });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
