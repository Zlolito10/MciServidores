import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { parse } from '@babel/parser';
import traverse from '@babel/traverse';
import generate from '@babel/generator';

const source = await readFile(new URL('../frontend/src/pages/Login.jsx', import.meta.url), 'utf8');
let handler;
traverse(parse(source, { sourceType: 'module', plugins: ['jsx'] }), {
  VariableDeclarator(path) {
    if (path.node.id.name === 'handlePasswordLogin') handler = generate(path.node.init).code;
  },
});
assert.ok(handler, 'Missing password login handler');

const password = '  FiCtIoNaL password  ';
const username = '  Test.User  ';
const signIn = ['signIn', 'test.user@church.app', password];
const sessionLogin = ['POST', '/api/sessionLogin', { idToken: 'test-id-token' }];
const strictLogin = ['POST', '/api/passwordLogin', { username: 'test.user', password }];

async function submit({
  input = username, strict = false, bff = strict, busy = false,
  failure, cookie = true, sessionFails = false,
} = {}) {
  const calls = [], auth = {};
  let prevented = false, submitting = false, error = '', usernameError = '';
  const inputRef = value => ({ current: { value, focus() {}, select() {} } });
  const context = {
    username: input, password, busy,
    usernameRef: inputRef(input), passwordRef: inputRef(password),
    setSubmitting: value => { submitting = value; },
    setError: value => { error = value; },
    setUsernameError: value => { usernameError = value; },
    setInfoMessage() {},
    isBffEnabled: () => bff,
    isStrictBffAuth: () => strict,
    isHybridAuthEnabled: () => true,
    authReady: Promise.resolve(),
    firebaseAuth: auth,
    S: async () => {
      calls.push(['loadAuth']);
      return {
        async signInWithEmailAndPassword(instance, email, secret) {
          assert.equal(instance, auth);
          calls.push(['signIn', email, secret]);
          if (failure) throw Object.assign(new Error('fixture failure'), { code: failure });
          return { user: { getIdToken: async () => 'test-id-token' } };
        },
      };
    },
    bffFetch: async (route, options) => {
      calls.push(options?.json ? [options.method, route, { ...options.json }] : [options?.method ?? 'GET', route]);
      if (sessionFails && route === '/api/sessionLogin') throw new Error('fixture session unavailable');
      return route === '/api/me' ? { ok: cookie } : { csrfToken: 'test-csrf' };
    },
    Y: value => calls.push(['csrf', value]),
    refreshUserProfile: async () => calls.push(['profile']),
    navigate: path => calls.push(['navigate', path]),
    console: { error() {} },
  };
  const login = vm.runInNewContext(`(${handler})`, context);
  await login({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true, 'The form must prevent a native submission');
  assert.equal(submitting, false, 'The form must leave the submitting state');
  return { calls, hasError: Boolean(error || usernameError) };
}

test('hybrid login normalizes only the username and exchanges the ID token for a session', async () => {
  const { calls, hasError } = await submit();
  assert.equal(hasError, false);
  assert.deepEqual(calls, [
    ['loadAuth'], signIn, sessionLogin,
    ['csrf', 'test-csrf'], ['profile'], ['navigate', '/dashboard'],
  ]);
});

test('hybrid login can continue with the Firebase session if the cookie exchange fails', async () => {
  const { calls, hasError } = await submit({ sessionFails: true });
  assert.equal(hasError, false);
  assert.deepEqual(calls, [['loadAuth'], signIn, sessionLogin, ['navigate', '/dashboard']]);
});

test('BFF login cannot enter the dashboard if the cookie exchange fails', async () => {
  const { calls, hasError } = await submit({ bff: true, sessionFails: true });
  assert.equal(hasError, true);
  assert.deepEqual(calls, [['loadAuth'], signIn, sessionLogin]);
});

test('a second password submission is ignored during sign-in', async () => {
  const { calls, hasError } = await submit({ busy: true });
  assert.equal(hasError, false);
  assert.deepEqual(calls, []);
});

test('strict BFF normalizes only the username and checks the cookie before loading the profile', async () => {
  const { calls, hasError } = await submit({ strict: true });
  assert.equal(hasError, false);
  assert.deepEqual(calls, [
    strictLogin, ['csrf', 'test-csrf'], ['GET', '/api/me'], ['profile'], ['navigate', '/dashboard'],
  ]);
});

test('strict BFF reports a missing session without entering the dashboard', async () => {
  const { calls, hasError } = await submit({ strict: true, cookie: false });
  assert.equal(hasError, true);
  assert.deepEqual(calls, [strictLogin, ['csrf', 'test-csrf'], ['GET', '/api/me']]);
});

for (const failure of ['auth/invalid-credential', 'auth/too-many-requests']) {
  test(`password login reports ${failure} and stops before session creation`, async () => {
    const { calls, hasError } = await submit({ input: 'test.user', failure });
    assert.equal(hasError, true);
    assert.deepEqual(calls, [['loadAuth'], signIn]);
  });
}

for (const strict of [false, true]) {
  test(`${strict ? 'strict BFF' : 'hybrid'} rejects invalid usernames before loading Auth or calling the API`, async () => {
    for (const input of ['', '   ', 'test user', 'test\tuser', 'test.user@example.invalid']) {
      const { calls, hasError } = await submit({ input, strict });
      assert.deepEqual(calls, [], JSON.stringify(input));
      assert.equal(hasError, true, JSON.stringify(input));
    }
  });
}
