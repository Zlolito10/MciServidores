import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const { outputFiles } = buildSync({
  absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
  entryPoints: ['frontend/src/components/AccessHelp.jsx'],
  bundle: true, write: false, format: 'cjs',
  external: ['../vendor/*', '../firebase/*'],
});

// Run the JSX handlers and the REST adapter together, without a real window
// or Firebase project. Hooks persist across manual renders in the same test.
function fixture({ expired = false } = {}) {
  const slots = [], requests = [], successes = [];
  let cursor = 0, cleared = false;
  const React = {
    createElement(type, props, ...children) {
      return typeof type === 'function' ? type({ ...props, children }) : { type, props, children };
    },
    Fragment: 'fragment',
    useState(value) {
      const key = cursor++;
      if (!(key in slots)) slots[key] = value;
      return [slots[key], next => { slots[key] = next; }];
    },
    useRef(value) {
      const key = cursor++;
      return slots[key] ??= { current: value };
    },
    useEffect() {},
  };
  const module = {};
  const projectId = 'mcimachala-servidor';
  vm.runInNewContext(outputFiles[0].text, {
    module, AbortController, setTimeout, clearTimeout,
    window: { location: { origin: 'https://' + projectId + '.web.app' } },
    require(name) {
      if (name.includes('vendor-react-')) return { r: React };
      if (name.endsWith('/firebase/client.js')) return { firebaseConfig: { projectId, apiKey: 'fixture' } };
      return {};
    },
    fetch: async (_, opts) => {
      requests.push(JSON.parse(opts.body));
      return expired && requests.length > 1
        ? Response.json({ error: { message: 'EXPIRED_OOB_CODE' } }, { status: 400 })
        : Response.json({ requestType: 'PASSWORD_RESET', email: 'test.user@church.app' });
    },
  });
  function flatten(node) {
    if (Array.isArray(node)) return node.flatMap(flatten);
    return !node?.children ? [] : [node, ...flatten(node.children)];
  }
  function render() {
    cursor = 0;
    return flatten(module.exports.AccessHelp({
      initialUsername: ' Test.User ', onSuccess: name => successes.push(name),
    }));
  }
  const fields = {
    newPassword: { value: 'synthetic password' },
    repeatPassword: { value: 'different value', focus() {} },
  };
  async function submit() {
    let prevented = false;
    const form = render().find(n => n.type === 'form');
    await form.props.onSubmit({
      preventDefault() { prevented = true; },
      currentTarget: {
        reportValidity: () => true, elements: { namedItem: id => fields[id] },
        reset() { cleared = true; },
      },
    });
    assert.ok(prevented);
  }
  function click(text) {
    const button = render().find(n => n.type === 'button' && n.children.includes(text));
    button.props.onClick();
  }
  async function enterCode() {
    click('Ya tengo un código');
    const code = render().find(n => n.props?.autoComplete === 'one-time-code');
    code.props.onChange({ target: { value: 'synthetic-recovery-fixture' } });
    await submit();
  }
  return { fields, requests, successes, render, submit, enterCode, click, cleared: () => cleared };
}

test('preparing the message requires no network, and the username can be corrected', async () => {
  const f = fixture();
  await f.submit();
  const message = f.render().find(n => n.type === 'textarea');
  assert.match(message.props.value, /test\.user/);
  assert.equal(message.props.readOnly, true);
  assert.ok(f.render().filter(n => n.type === 'a').every(n => !n.props.href.includes('test.user')));
  f.click('Corregir usuario');
  assert.ok(f.render().some(n => n.props?.autoComplete === 'username'));
  assert.deepEqual(f.requests, []);
});

test('the new password form appears only after verification, confirms both fields and returns to login', async () => {
  const f = fixture();
  const passwords = () => f.render().filter(n => n.props?.autoComplete === 'new-password');
  assert.equal(passwords().length, 0);
  await f.enterCode();
  assert.deepEqual(passwords().map(n => n.props.name), ['newPassword', 'repeatPassword']);
  assert.equal(new Set(passwords().map(n => n.props.id)).size, 2);
  await f.submit();
  assert.equal(f.requests.length, 1);
  assert.ok(f.render().some(n => n.props?.role === 'alert' && n.children[0].includes('no coinciden')));
  f.fields.repeatPassword.value = f.fields.newPassword.value;
  await f.submit();
  assert.equal(f.requests.length, 2);
  assert.ok(f.cleared());
  assert.deepEqual(f.successes, ['test.user']);
});

test('expiry while saving discards the password fields and returns to an empty code', async () => {
  const f = fixture({ expired: true });
  await f.enterCode();
  f.fields.repeatPassword.value = f.fields.newPassword.value;
  await f.submit();
  assert.equal(f.requests.length, 2);
  assert.ok(!f.render().some(n => n.props?.autoComplete === 'new-password'));
  assert.equal(f.render().find(n => n.props?.autoComplete === 'one-time-code').props.value, '');
  assert.ok(f.render().some(n => n.props?.role === 'alert'));
  assert.deepEqual(f.successes, []);
});
