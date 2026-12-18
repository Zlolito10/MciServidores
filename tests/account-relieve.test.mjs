import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildSync } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const asset = name => readFile(new URL('../' + name, import.meta.url));

test('Relieve loads only the local logo, Manrope and the contour drawing', async () => {
  const { metafile, warnings } = buildSync({
    absWorkingDir: root, entryPoints: ['frontend/styles/account.css'],
    bundle: true, write: false, metafile: true, external: ['/*'],
  });
  assert.deepEqual(warnings, [], 'Fix CSS warnings before shipping Relieve');
  const urls = new Set(metafile.outputs['account.css'].imports.map(item => item.path));
  assert.deepEqual(urls, new Set(['/mci-logo-pagina.png', '/fonts/manrope.woff2', '/images/relieve.svg']));
  const logo = await asset('recovered/hosting/mci-logo-pagina.png');
  assert.equal(logo.toString('ascii', 1, 4), 'PNG');
  const font = await asset('frontend/public/fonts/manrope.woff2');
  assert.equal(font.toString('ascii', 0, 4), 'wOF2');
  assert.equal(font.readUInt32BE(8), font.length, 'Truncated Manrope font');
});

test('Relieve contours are standalone static paths with no external dependencies', async () => {
  const svg = (await asset('frontend/public/images/relieve.svg')).toString('utf8');
  assert.match(svg, /^\s*<svg\b[\s\S]*<path\b[\s\S]*<\/svg>\s*$/);
  assert.doesNotMatch(svg, /<(?!\/?(?:svg|rect|path)\b)|\b(?:href|src|on\w+|style)\s*=|url\s*\(/i);
});

// Render the actual JSX in memory. Leave Firebase, navigation and effects inactive.
const { outputFiles } = buildSync({
  absWorkingDir: root, bundle: true, write: false, format: 'cjs',
  stdin: {
    resolveDir: root,
    contents: `export { LoginPage } from './frontend/src/pages/Login.jsx';
               export { RegisterPage } from './frontend/src/pages/Register.jsx';`,
  },
  external: ['../vendor/*', '../services/*', '../auth/*', '../app/*', '../firebase/*'],
});

function render(page, strict = false) {
  const React = {
    createElement(type, props, ...children) {
      return typeof type === 'function' ? type({ ...props, children }) : { type, props, children };
    },
    Fragment: 'fragment',
    useState: value => [value, () => {}], useRef: current => ({ current }),
    useCallback: fn => fn, useEffect() {},
  };
  const module = {};
  vm.runInNewContext(outputFiles[0].text, {
    module,
    require(name) {
      if (name.includes('vendor-react-')) return { r: React, u: () => () => {}, c: () => ({}), L: 'link' };
      if (name.endsWith('/AuthProvider.jsx')) return { useAuth: () => ({}) };
      if (name.endsWith('/runtime.jsx')) return { isBffEnabled: () => strict, isStrictBffAuth: () => strict };
      return {};
    },
  });
  function elements(node) {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!node || typeof node !== 'object') return [];
    return [node, ...elements(node.children)];
  }
  return elements(module.exports[page]());
}

for (const strict of [false, true]) {
  test(strict ? 'Strict BFF omits Google and its separator' : 'Google precedes username and password without submitting the form', () => {
    const nodes = render('LoginPage', strict);
    const controls = nodes.flatMap(({ type, props, children }) => {
      if (type === 'input') return [props.autoComplete];
      if (type === 'button' && children.includes('Continuar con Google')) {
        assert.equal(props.type, 'button');
        return ['google'];
      }
      return type === 'button' && props.type === 'submit' ? ['submit'] : [];
    });
    const credentials = ['username', 'current-password', 'submit'];
    assert.deepEqual(controls, strict ? credentials : ['google', ...credentials]);
    assert.equal(nodes.some(node => node.props?.className === 'mci-or'), !strict);
    const help = nodes.find(node => node.children.includes('¿Olvidaste tu contraseña?'));
    assert.equal(help?.props.type, 'button', 'Help must not submit credentials');
    assert.equal(typeof help.props.onClick, 'function');
    assert.ok(nodes.some(node => node.props?.to === '/register'));
  });
}

test('Login and registration share the accessible MCI mark and keep distinct autofill fields', () => {
  const registration = render('RegisterPage');
  for (const nodes of [render('LoginPage'), registration]) {
    assert.equal(nodes.filter(node => node.props?.role === 'img' && node.props['aria-label'] === 'MCI').length, 1);
    assert.equal(nodes.some(node => node.type === 'img'), false, 'The old cover must not be downloaded');
  }
  const inputs = registration.filter(node => node.type === 'input');
  assert.deepEqual(inputs.map(node => node.props.autoComplete), ['name', 'username', 'new-password']);
  assert.ok(registration.some(node => node.props?.to === '/login'));
});
