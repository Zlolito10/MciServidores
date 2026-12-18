import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parse } from 'acorn';
import { buildLoginModule } from '../scripts/lib/login-module.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = await readFile(new URL('../recovered/hosting/assets/App-BPrQ3EPG.js', import.meta.url), 'utf8');
const patched = await buildLoginModule({ root, source });
const moduleBody = text => parse(text, { ecmaVersion: 'latest', sourceType: 'module' }).body;
const declarations = text => Object.fromEntries(moduleBody(text)
  .filter(node => node.type === 'VariableDeclaration')
  .flatMap(node => node.declarations.map(decl => [decl.id.name, decl])));
const original = declarations(source);
const updated = declarations(patched);
const views = updated.__mciLoginViews;
const viewSource = patched.slice(views.init.start, views.init.end);
const firebaseImport = 'import("./vendor-firebase-BjYbfC3F.js")';

test('only the two public views and their private bindings change, preserving the published router and module exports byte for byte', async () => {
  const arrow = 'import{A as __mciArrowRight}from"./vendor-ui-CnvYSvQL.js";';
  assert.equal(patched.split(arrow).length, 2);
  assert.equal(patched.slice(0, views.start).replace(arrow, ''), source.slice(0, original.or.start));
  assert.equal(patched.slice(views.end, updated.ir.end), ',or=__mciLoginViews.LoginPage,ir=__mciLoginViews.RegisterPage');
  assert.equal(patched.slice(updated.ir.end), source.slice(original.ir.end));
  assert.ok(patched.includes('path:"/login",element:e.jsx(or,{})'));
  assert.ok(patched.includes('path:"/register",element:e.jsx(ir,{})'));
  assert.equal(viewSource.split(firebaseImport).length, 4, 'login, Google and registration use the existing SDK');
  assert.doesNotMatch(viewSource, /initializeApp\(|__MCI_RECOVERY_ENV__|import\((?!".\/vendor-firebase-BjYbfC3F\.js")/);
  assert.equal(await buildLoginModule({ root, source }), patched, 'repeated builds must be deterministic');
});

test('a revised publication, wrong input or an already patched App cannot be silently modified', async () => {
  for (const changed of [source + ' ', source.replace('path:"/login"', 'path:"/signin"'), patched, null]) {
    await assert.rejects(buildLoginModule({ root, source: changed }), /SHA-256/);
  }
  await assert.rejects(buildLoginModule({ root: '.', source }), /absolute/);
});

test('the bridge aliases identify the original React, CSRF, Firebase and provider declarations', () => {
  const imports = moduleBody(patched).filter(node => node.type === 'ImportDeclaration');
  function checkImport(file, aliases) {
    const symbols = imports.filter(node => node.source.value === './' + file).flatMap(node => node.specifiers);
    for (const [name, local] of Object.entries(aliases)) {
      assert.equal(symbols.find(s => s.imported.name === name)?.local.name, local);
    }
  }
  checkImport('vendor-react-BwINE3B3.js', { r: 'o', u: 'Be', c: 'We', L: 'mt' });
  checkImport('vendor-ui-CnvYSvQL.js', { A: '__mciArrowRight', L: 'ue', U: 'Oe', a: 'gt', E: 'pt', b: 'xt' });
  checkImport('vendor-firebase-BjYbfC3F.js', { G: 'Yt', A: 'ne', B: 'oe', j: 'Xt', e: 'Jt', f: 'Kt' });
  checkImport('index-BU_ZgoWo.js', { j: 'e' });
  const init = name => patched.slice(updated[name].init.start, updated[name].init.end);
  assert.equal(init('Le'), 'Xt(Us)');
  assert.ok(init('D').startsWith('Jt(Le,'));
  assert.ok(init('X').startsWith('Kt(Le,'));
  assert.equal(init('tt'), 'new Yt');
  assert.equal(init('Ae'), 'Promise.resolve()');
  assert.equal(init('le'), '()=>o.useContext(Et)');
  assert.equal(init('Y'), 't=>{ze=t}');
  assert.ok(init('O').includes('x-xsrf-token'));
  assert.equal(init('nr'), '()=>!0');
  assert.equal(init('Nt'), '{}');
  assert.ok(init('K').includes('VITE_ENABLE_BFF'));
  assert.ok(init('Ie').includes('VITE_BFF_STRICT_AUTH'));
});

// Exercise the actual generated initializer, supplying the same binding names
// as the pinned App. Fake the lazy SDK at the import boundary, never in Hosting.
function fixture({ bff = false, strict = false, page = 'LoginPage' } = {}) {
  let index, slots;
  const state = new Map(), calls = [];
  function jsx(type, props = {}) {
    if (typeof type !== 'function') return { type, props };
    const parent = { index, slots };
    if (!state.has(type)) state.set(type, []);
    slots = state.get(type);
    index = 0;
    const element = type(props);
    ({ index, slots } = parent);
    return element;
  }
  function flatten(element) {
    if (Array.isArray(element)) return element.flatMap(flatten);
    if (!element?.props) return [];
    return [element, ...flatten(element.props.children)];
  }
  const user = { uid: 'fixture', getIdToken: async () => 'fixture-id' };
  const auth = {}, db = {};
  const provider = { setCustomParameters: options => calls.push(['select', options.prompt]) };
  const namespace = {
    e: { jsx, jsxs: jsx, Fragment: 'fragment' },
    o: {
      useEffect() {}, useCallback: fn => fn,
      useRef(initial) { const n = index++; return slots[n] ??= { current: initial }; },
      useState(initial) {
        const n = index++, local = slots;
        if (!(n in local)) local[n] = initial;
        return [local[n], next => { local[n] = next; }];
      },
    },
    Be: () => path => calls.push(['navigate', path]), We: () => ({}), mt: 'Link',
    __mciArrowRight: 'Arrow', ue: 'Spinner', Oe: 'User', gt: 'Lock', pt: 'Hide', xt: 'Show',
    K: () => bff, Ie: () => strict, nr: () => true,
    D: auth, X: db, Us: { projectId: 'mcimachala-servidor', apiKey: 'fixture' },
    Ae: Promise.resolve(), tt: provider,
    le: () => ({ refreshUserProfile: async () => calls.push(['refresh']) }),
    O: async (url, opts) => {
      calls.push(['api', url, opts?.method || 'GET', opts?.json && { ...opts.json }]);
      return { ok: true, csrfToken: 'fixture-csrf' };
    },
    Y: token => calls.push(['csrf', token]),
    ne: (store, path, uid) => [store === db, path, uid],
    oe: async (ref, profile) => calls.push(['save', ref, profile.role, profile.username, profile.email, profile.name]),
    sdk: { a9: {
      async signInWithEmailAndPassword(instance, email, password) {
        calls.push(['password', instance === auth, email, password]); return { user };
      },
      async signInWithPopup(instance, google) {
        calls.push(['popup', instance === auth, google === provider]); return { user };
      },
      async createUserWithEmailAndPassword(instance, email, password) {
        calls.push(['create', instance === auth, email, password]); return { user };
      },
    } },
    window: { location: { origin: 'https://mcimachala-servidor.web.app' } },
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, options) => {
      calls.push(['reset', url, JSON.parse(options.body)]);
      return Response.json({ requestType: 'PASSWORD_RESET', email: 'example@church.app' });
    },
  };
  const components = vm.runInNewContext(viewSource.replaceAll(firebaseImport, 'Promise.resolve(sdk)'), namespace);
  function render() {
    return flatten(jsx(components[page]));
  }
  const input = (id, value) => render().find(n => n.props.id === id).props.onChange({ target: { value } });
  const click = label => render().find(n => n.type === 'button' && [n.props.children].flat().includes(label)).props.onClick();
  const submit = () => render().find(n => n.type === 'form').props.onSubmit({
    preventDefault() {}, currentTarget: { reportValidity: () => true },
  });
  input('mci-username', ' Example ');
  input('mci-password', '  fixture password  ');
  return { calls, render, input, click, submit };
}

const session = ['api', '/api/sessionLogin', 'POST', { idToken: 'fixture-id' }];
const csrf = ['csrf', 'fixture-csrf'];
const me = ['api', '/api/me', 'GET', undefined];
const dashboard = ['navigate', '/dashboard'];

test('published hybrid password and strict BFF logins bind the correct Auth, cookie and context hooks', async () => {
  const plain = fixture();
  await plain.submit();
  assert.deepEqual(plain.calls, [
    ['password', true, 'example@church.app', '  fixture password  '], session, csrf, ['refresh'], dashboard,
  ]);
  const strict = fixture({ bff: true, strict: true });
  assert.ok(!strict.render().some(n => n.props.className === 'mci-action mci-google'));
  await strict.submit();
  assert.deepEqual(strict.calls, [
    ['api', '/api/passwordLogin', 'POST', { username: 'example', password: '  fixture password  ' }],
    csrf, me, ['refresh'], dashboard,
  ]);
});

test('Google uses the existing provider, checks the BFF session when enabled and navigates only once', async () => {
  for (const bff of [false, true]) {
    const f = fixture({ bff });
    await f.click('Continuar con Google');
    assert.deepEqual(f.calls, [
      ['select', 'select_account'], ['popup', true, true],
      ...(bff ? [session, csrf, me, ['refresh']] : []), dashboard,
    ]);
  }
});

test('registration reuses published Firestore and Auth and creates only a regular profile', async () => {
  const f = fixture({ page: 'RegisterPage' });
  f.input('mci-full-name', ' Usuario Ejemplo ');
  await f.submit();
  assert.deepEqual(f.calls, [
    ['create', true, 'example@church.app', '  fixture password  '],
    ['save', [true, 'users', 'fixture'], 'user', 'example', 'example@church.app', 'Usuario Ejemplo'],
    dashboard,
  ]);
});

test('the help view uses the published project config and reaches new password only after code verification', async () => {
  const f = fixture();
  f.click('¿Olvidaste tu contraseña?');
  f.click('Ya tengo un código');
  f.input('mci-code', 'synthetic-test-code-for-fixture');
  await f.submit();
  assert.deepEqual(f.calls, [[
    'reset', 'https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=fixture',
    { oobCode: 'synthetic-test-code-for-fixture' },
  ]]);
  assert.deepEqual(f.render().filter(n => n.props.autoComplete === 'new-password').map(n => n.props.name),
    ['newPassword', 'repeatPassword']);
});
