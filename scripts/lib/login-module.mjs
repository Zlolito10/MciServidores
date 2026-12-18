import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'acorn';
import { build } from 'esbuild';

// Minified names are private to this particular published build. Refuse to
// reuse this mapping on a different release, even if its file names match.
const appHash = 'faea9e34836d2226a4060a7832c81fdcef62450cc824fbbe6f7b0b205f8b5025';
const entry = 'index-BU_ZgoWo.js';
const react = 'vendor-react-BwINE3B3.js';
const firebase = 'vendor-firebase-BjYbfC3F.js';
const ui = 'vendor-ui-CnvYSvQL.js';
const vendors = {
  [entry]: '9abc2e62e034239b513addd5b9c383dcf280ba8e78f9e65d484e05fc625620ba',
  [react]: 'dd9bfea1fc529da33026af8e6f1f70bdd0b786740d8427d6732ff87cef694052',
  [firebase]: 'da763d3f2b134b1d8cb30d4bf7414f876d568491a2b08c8db249b9f5c8231b8f',
  [ui]: '943bf537ad154d9fb3d5504e8cf403f0f745680b3a0f1d79bb5cbd2fd451bf1d',
};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const parseModule = source => parse(source, { ecmaVersion: 'latest', sourceType: 'module' });

// Inline only the new view layer. All state, hooks, providers and SDK instances
// must be the very same objects as those used by the existing dashboard.
const bridges = {
  ['../vendor/' + react]: { r: 'o', u: 'Be', c: 'We', L: 'mt' },
  ['../vendor/' + ui]: { A: '__mciArrowRight', L: 'ue', U: 'Oe', a: 'gt', E: 'pt', b: 'xt' },
  ['../vendor/' + firebase]: { A: 'ne', B: 'oe' },
  '../auth/AuthProvider.jsx': { useAuth: 'le' },
  '../app/runtime.jsx': {
    isBffEnabled: 'K', isStrictBffAuth: 'Ie', isHybridAuthEnabled: 'nr', bffFetch: 'O', Y: 'Y',
  },
  '../firebase/client.js': {
    firebaseAuth: 'D', firestoreDb: 'X', firebaseConfig: 'Us', authReady: 'Ae', googleProvider: 'tt',
    // No App Check provider is initialized by the pinned Hosting snapshot.
    getWebAppCheckToken: 'null',
  },
  '#mci/jsx-runtime': { jsx: 'e.jsx', jsxs: 'e.jsxs', Fragment: 'e.Fragment' },
};
const viewSources = new Set([
  'pages/Login.jsx', 'pages/Register.jsx', 'components/AccountLayout.jsx',
  'components/AccessHelp.jsx', 'services/module-loader.js', 'services/username-recovery.js',
]);

async function compileViews(root) {
  const src = path.join(root, 'frontend', 'src');
  const result = await build({
    absWorkingDir: root, write: false, logLevel: 'silent',
    stdin: {
      resolveDir: src,
      contents: `export { LoginPage } from './pages/Login.jsx';
                 export { RegisterPage } from './pages/Register.jsx';`,
    },
    bundle: true, format: 'iife', globalName: '__views', minify: true,
    target: 'es2022', jsx: 'automatic', jsxImportSource: '#mci', charset: 'utf8',
    plugins: [{
      name: 'published-auth-bindings',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args => {
          if (args.kind === 'dynamic-import' && args.path === '../vendor/' + firebase) {
            return { path: './' + firebase, external: true };
          }
          if (Object.hasOwn(bridges, args.path)) return { path: args.path, namespace: 'published' };
          const file = path.resolve(args.resolveDir, args.path);
          const relative = path.relative(src, file).split(path.sep).join('/');
          if (!viewSources.has(relative)) throw new Error('Unexpected login dependency: ' + relative);
          return { path: file };
        });
        builder.onLoad({ filter: /.*/, namespace: 'published' }, args => ({
          contents: Object.entries(bridges[args.path]).map(([name, binding]) =>
            'export const ' + name + '=' + (binding === 'null' ? 'null' : '__published.' + binding) + ';'
          ).join('\n'),
        }));
      },
    }],
  });
  if (result.warnings.length || result.outputFiles.length !== 1) throw new Error('Unexpected login compilation output');
  // Place the bridge outside esbuild's scope so short minified variables
  // cannot shadow the original application's aliases.
  const names = new Set(Object.values(bridges).flatMap(group => Object.values(group))
    .filter(value => value !== 'null').map(value => value.split('.')[0]));
  return '((__published)=>{' + result.outputFiles[0].text + 'return __views})({' + [...names].join(',') + '})';
}

export async function buildLoginModule({ root, source }) {
  if (!path.isAbsolute(root)) throw new Error('Login build requires an absolute project root');
  if (typeof source !== 'string' || digest(source) !== appHash) throw new Error('Unrecognized published App module SHA-256');
  await Promise.all(Object.entries(vendors).map(async ([filename, hash]) => {
    const vendor = await readFile(path.join(root, 'recovered', 'hosting', 'assets', filename));
    if (digest(vendor) !== hash) throw new Error('Published login dependency SHA-256 mismatch: ' + filename);
  }));
  const { body } = parseModule(source);
  const imports = body.filter(node => node.type === 'ImportDeclaration');
  const bindings = body.filter(node => node.type === 'VariableDeclaration' && node.kind === 'const')
    .flatMap(node => node.declarations);
  const login = bindings.find(node => node.id.name === 'or');
  const register = bindings.find(node => node.id.name === 'ir');
  const uiImport = imports.find(node => node.source.value === './' + ui);
  if (!uiImport || login?.init.type !== 'ArrowFunctionExpression' || register?.init.type !== 'ArrowFunctionExpression'
      || !(uiImport.end < login.start && login.end < register.start)) throw new Error('Unexpected published account declarations');

  const views = await compileViews(root);
  // Preserve all original byte ranges except the two arrow functions. Each
  // declarator is part of a longer const statement shared with other features.
  const patched = source.slice(0, uiImport.end) +
    'import{A as __mciArrowRight}from"./' + ui + '";' +
    source.slice(uiImport.end, login.start) +
    '__mciLoginViews=' + views + ',' +
    source.slice(login.start, login.init.start) + '__mciLoginViews.LoginPage' +
    source.slice(login.init.end, register.init.start) + '__mciLoginViews.RegisterPage' +
    source.slice(register.init.end);
  parseModule(patched);
  return patched;
}
