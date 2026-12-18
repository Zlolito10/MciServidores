import test from 'node:test';
import assert from 'node:assert/strict';
import { requestLoginCode, requirePrivateTerminal } from '../scripts/issue-login-code.mjs';

const project = 'mcimachala-servidor';
const email = 'test.user@church.app';
const testCode = 'Synthetic_Test-'.repeat(4);
const action = 'https://' + project + '.firebaseapp.com/__/auth/action';
const link = action + '?mode=resetPassword&oobCode=' + testCode + '&lang=es';
const privateTerminal = {
  argv: ['node', 'script'], stdin: { isTTY: true }, stdout: { isTTY: true }, stderr: { isTTY: true }, env: {},
};

test('issuance refuses arguments, redirections, emulators and debug logging', () => {
  requirePrivateTerminal(privateTerminal);
  for (const override of [
    { argv: [...privateTerminal.argv, 'extra'] }, { stdin: {} }, { stdout: {} }, { stderr: {} },
    { env: { FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099' } }, { env: { FUNCTIONS_EMULATOR: 'true' } },
    { env: { NODE_DEBUG: 'http' } }, { env: { GOOGLE_SDK_NODE_LOGGING: 'all' } }, { env: { TERM: 'dumb' } },
  ]) {
    assert.throws(() => requirePrivateTerminal({ ...privateTerminal, ...override }), /PRIVATE_TERMINAL_REQUIRED/);
  }
});

function fixture({ answers = [' Test.User ', 'test.user'], account, result = link, fail, abort } = {}) {
  const calls = [];
  const openAuth = id => {
    calls.push(['project', id]);
    return {
      async getUserByEmail(value) {
        calls.push(['lookup', value]);
        abort?.abort();
        return { disabled: false, email, providerData: [{ providerId: 'password' }], ...account };
      },
      async generatePasswordResetLink(value) {
        calls.push(['issue', value]);
        if (fail) throw new Error('sensitive SDK detail ' + link);
        return result;
      },
    };
  };
  return { calls, run: () => requestLoginCode(async () => answers.shift(), openAuth, abort?.signal) };
}

test('requires a valid username and a matching identity confirmation before opening Auth', async () => {
  for (const answers of [[''], ['a@b'], ['a b'], ['a\u202eb'], ['a'.repeat(129)], ['ana', ''], ['ana', 'otro']]) {
    const { calls, run } = fixture({ answers });
    await assert.rejects(run(), /INVALID_USERNAME|CANCELLED/);
    assert.deepEqual(calls, []);
  }
});

test('uses the fixed project and internal username, returning only the one-time code', async () => {
  const { calls, run } = fixture();
  assert.equal(await run(), testCode);
  assert.deepEqual(calls, [['project', project], ['lookup', email], ['issue', email]]);
});

test('stops before issuance for an ineligible account or cancelled operation', async () => {
  for (const options of [
    { account: { disabled: true } }, { account: { email: 'other@church.app' } },
    { account: { providerData: [{ providerId: 'google.com' }] } },
    { account: { providerData: [] } }, { abort: new AbortController() },
  ]) {
    const { calls, run } = fixture(options);
    await assert.rejects(run(), /ISSUE_FAILED/);
    assert.deepEqual(calls, [['project', project], ['lookup', email]]);
  }
});

test('rejects unexpected Firebase links and suppresses details in failures', async () => {
  for (const result of [
    'invalid', link.replace('https:', 'http:'), link.replace(project, 'another-project'),
    link.replace('resetPassword', 'verifyEmail'), link + '&mode=resetPassword', link + '&oobCode=duplicate',
    link.replace(testCode, ''), link.replace(testCode, 'a'.repeat(19)), link.replace(testCode, 'a'.repeat(257)),
    link.replace(testCode, testCode + '%0A'), link.replace('action?', 'other?'),
  ]) {
    await assert.rejects(fixture({ result }).run(), { message: 'ISSUE_FAILED' });
  }
  await assert.rejects(fixture({ fail: true }).run(), { message: 'ISSUE_FAILED' });
});
