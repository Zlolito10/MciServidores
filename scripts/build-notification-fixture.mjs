import {build} from 'esbuild';
import {copyFile,mkdir,writeFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
// Keep the real-project fixture separate from the demo and release build trees.
const fixtureRoot=path.join(root,'recovery/private/fcm-fixture');
const destination=path.join(fixtureRoot,'__browser-tests');
await mkdir(destination,{recursive:true});
const source=path.join(root,'frontend/src/services/notifications.js');
// Public web configuration recovered from the published application. No user
// session, Firestore instance or backend is initialized in this fixture.
const config={apiKey:'AIzaSyCJFCaTuhu_Tz1kPVIsZBeWcLdxdTlED-Y',authDomain:'mcimachala-servidor.firebaseapp.com',projectId:'mcimachala-servidor',messagingSenderId:'584384917166',appId:'1:584384917166:web:bae42d13f0da36961dc73f'};
const result=await build({absWorkingDir:root,entryPoints:['tests/browser-fixtures/notifications.js'],outfile:path.join(destination,'notifications.js'),bundle:true,format:'esm',target:'es2022',metafile:true,legalComments:'linked',plugins:[{name:'isolated-messaging-fixture',setup(builder){
 builder.onResolve({filter:/^\.\.\/(?:app\/(?:App|runtime)\.jsx|firebase\/client\.js)$/},args=>path.resolve(args.importer)===source?{path:'context',namespace:'mci-notification-fixture'}:undefined);
 builder.onLoad({filter:/.*/,namespace:'mci-notification-fixture'},()=>({contents:`import {j as initializeApp} from './frontend/src/vendor/vendor-firebase-BjYbfC3F.js'; export const firebaseApp=initializeApp(${JSON.stringify(config)},'mci-recovery-notification-fixture');export const firestoreDb=null;export const isBffEnabled=()=>true;export const bffFetch=()=>{throw new Error('FIXTURE_BACKEND_FORBIDDEN')};`,resolveDir:root}));
 builder.onLoad({filter:/services[\\/]notifications\.js$/},async args=>({contents:await readFile(args.path,'utf8')+'\nconst fixtureMessaging=()=>gn(firebaseApp);\nexport {fixtureMessaging,wn as fixtureGetToken,mn as fixtureVapid,Bt as fixtureDeleteToken,$t as fixtureStoredToken,Ae as fixtureMessagingDatabase,Ee as fixtureMessagingKey,L as fixtureInstallationsDatabase};\n',loader:'js'}));
}}]});
const inputs=Object.keys(result.metafile.inputs);
if(inputs.some(value=>/frontend\/src\/(?:main\.jsx|app\/App\.jsx|firebase\/client\.js|auth\/)/.test(value)))throw Error('Fixture imported the application or authentication bootstrap');
await copyFile(path.join(root,'tests/browser-fixtures/notification-worker.js'),path.join(destination,'notification-worker.js'));
await copyFile(path.join(root,'frontend/public/firebase-messaging-logic.js'),path.join(fixtureRoot,'firebase-messaging-logic.js'));
await copyFile(path.join(root,'recovered/hosting/mci-logo.png'),path.join(fixtureRoot,'mci-logo.png'));
await writeFile(path.join(destination,'notifications.html'),`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MCI · Prueba FCM aislada</title><style>body{font:16px system-ui;max-width:780px;margin:40px auto;padding:20px;background:#f5f7fb;color:#142236}button{padding:12px;margin:6px;background:#245185;color:white;border:0;border-radius:7px}pre{white-space:pre-wrap}label{display:block;margin:20px 0}</style><h1>Prueba FCM aislada</h1><p>Este aviso silencioso se envía únicamente al navegador que lo solicita. Cuando empiece la cuenta regresiva, cambia a otra pestaña. Al recibir el aviso, púlsalo y luego retira el token y el worker.</p><label><input id="consent" type="checkbox"> Autorizo registrar este navegador y enviar un único aviso FCM sintético a este dispositivo.</label><button id="prepare">Preparar worker y receptor</button><button id="request">Registrar navegador y enviar una prueba</button><button id="inspect">Inspeccionar avisos</button><button id="cleanup">Retirar token y worker</button><pre id="state" role="status"></pre><script type="module" src="/__browser-tests/notifications.js"></script></html>`);
console.log(JSON.stringify({fixture:'/__browser-tests/notifications.html',modules:inputs.length,applicationBootstrapIncluded:false,productionPublicConfiguration:true,firestoreInitialized:false,requiresExplicitConsentAndLoopbackServer:true}));
