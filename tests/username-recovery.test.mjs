import test from 'node:test';
import assert from 'node:assert/strict';
import {
  passwordIssue, recoveryUsername, recoveryRequest, verifyRecovery,
} from '../frontend/src/services/username-recovery.js';
import { requestLoginCode } from '../scripts/issue-login-code.mjs';

const projectId = 'mcimachala-servidor';
const origin = 'https://' + projectId + '.web.app';
const username = ' Prueba.Uno ';
const code = 'Synthetic_MCI-'.repeat(3);
const password = '  synthetic passphrase  ';
const result = { requestType: 'PASSWORD_RESET', email: 'prueba.uno@church.app' };

function client(override = {}, respond = () => Response.json(result)) {
  const calls = [];
  const verify = () => verifyRecovery({
    config: { projectId, apiKey: 'fixture' }, username, code, origin,
    request: async (url, opts) => {
      calls.push({ url, ...opts, body: JSON.parse(opts.body) });
      return respond(calls.length);
    },
    ...override,
  });
  return { calls, verify };
}

test('the request message uses the normalized username alone and rejects ambiguous names', () => {
  assert.equal(recoveryUsername(username), 'prueba.uno');
  for (const bad of ['', 'ab cd', 'a@b', 'a\u202eb', 'a'.repeat(129), null]) {
    assert.equal(recoveryUsername(bad), '');
  }
  const copy = recoveryRequest(recoveryUsername(username));
  assert.match(copy, /prueba\.uno/);
  assert.doesNotMatch(copy, /https:|@church\.app|contraseña|Synthetic_MCI/);
});

test('operator code and client interoperate, verify before reset and preserve password whitespace', async () => {
  const issued = await requestLoginCode(async () => username, id => {
    assert.equal(id, projectId);
    return {
      async getUserByEmail(email) {
        assert.equal(email, result.email);
        return { email, disabled: false, providerData: [{ providerId: 'password' }] };
      },
      async generatePasswordResetLink() {
        return origin + '/__/auth/action?mode=resetPassword&oobCode=' + code;
      },
    };
  });
  const { verify, calls } = client({ code: ' ' + issued + '\n', getToken: async () => ({ token: 'app-proof' }) });
  const finish = await verify();
  assert.deepEqual(calls.map(c => c.body), [{ oobCode: code }]);
  await finish(password, password);
  await assert.rejects(finish(password, password), { code: 'invalid' });
  assert.deepEqual(calls.map(c => c.body), [{ oobCode: code }, { oobCode: code, newPassword: password }]);
  for (const req of calls) {
    assert.equal(req.url, 'https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=fixture');
    assert.equal(req.method, 'POST');
    assert.equal(req.credentials, 'omit');
    assert.equal(req.redirect, 'error');
    assert.equal(req.cache, 'no-store');
    assert.equal(req.headers['X-Firebase-AppCheck'], 'app-proof');
  }
});

test('no requests from preview, wrong projects, malformed input or a failing App Check provider', async () => {
  for (const override of [
    { origin: 'http://127.0.0.1:5225' }, { origin: origin + '.invalid' },
    { config: { apiKey: 'test', projectId: 'other' } }, { code: 'invalid' },
    { code: origin + '/?oobCode=' + code }, { username: 'admin@example.test' },
    { getToken: async () => { throw new Error('private detail'); } },
  ]) {
    const { calls, verify } = client(override);
    await assert.rejects(verify(), e => ['invalid', 'preview', 'unavailable'].includes(e.code));
    assert.equal(calls.length, 0);
  }
});

test('a mismatched username, wrong operation or a missing identity never reaches reset', async () => {
  for (const payload of [
    { ...result, email: 'otro@church.app' }, { ...result, email: 'prueba.uno@example.test' },
    { ...result, requestType: 'VERIFY_EMAIL' }, {}, null,
  ]) {
    const { calls, verify } = client({}, () => Response.json(payload));
    await assert.rejects(verify(), { code: 'invalid' });
    assert.deepEqual(calls.map(c => c.body), [{ oobCode: code }]);
  }
});

test('expired, disabled, used and malformed codes have the same error without server details', async () => {
  for (const reason of ['EXPIRED_OOB_CODE', 'INVALID_OOB_CODE', 'USER_DISABLED', 'EMAIL_NOT_FOUND']) {
    const { verify } = client({}, () => Response.json({ error: { message: reason + ' ' + code } }, { status: 400 }));
    await assert.rejects(verify(), { message: 'invalid', code: 'invalid' });
  }
});

test('checks password confirmation and prevents parallel submissions or reuse after expiry', async () => {
  const { calls, verify } = client({}, n => n === 1 ? Response.json(result) :
    Response.json({ error: { message: 'EXPIRED_OOB_CODE' } }, { status: 400 }));
  const finish = await verify();
  for (const [a, b] of [['short', 'short'], [password, 'different'], ['x'.repeat(129), 'x'.repeat(129)]]) {
    assert.ok(passwordIssue(a, b));
    await assert.rejects(finish(a, b), { code: 'weak' });
  }
  assert.equal(calls.length, 1);
  await Promise.all([0, 1].map(() => assert.rejects(finish(password, password), { code: 'invalid' })));
  await assert.rejects(finish(password, password), { code: 'invalid' });
  assert.equal(calls.length, 2);
});

test('server password policies allow correction and throttling is distinct from an invalid code', async () => {
  const { verify } = client({}, n => n === 2
    ? Response.json({ error: { message: 'WEAK_PASSWORD : policy' } }, { status: 400 })
    : Response.json(result));
  const finish = await verify();
  await assert.rejects(finish(password, password), { code: 'weak' });
  await finish(password + '2', password + '2');
  await assert.rejects(client({}, () => Response.json({}, { status: 429 })).verify(), { code: 'limit' });
  await assert.rejects(client({}, () => { throw new Error('private detail'); }).verify(), { message: 'unavailable' });
});
