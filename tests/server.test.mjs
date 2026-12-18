import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createSiteServer} from '../scripts/serve.mjs';
import {verifyHosting} from '../scripts/verify.mjs';
async function fixture(t,options){const server=await createSiteServer(options);await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections();}));return 'http://127.0.0.1:'+server.address().port;}
test('published snapshot is complete and matches its hashes',async()=>{assert.equal((await verifyHosting()).files.length,47);});
test('HTML navigation loads login',async t=>{const origin=await fixture(t);const r=await fetch(origin+'/login',{headers:{Accept:'text/html'}});assert.equal(r.status,200);assert.match(await r.text(),/MCI Servidores/);});
test('missing scripts never return SPA HTML',async t=>{const origin=await fixture(t);assert.equal((await fetch(origin+'/assets/missing.js',{headers:{Accept:'text/html'}})).status,404);});
test('unknown non-navigation paths return 404',async t=>{const origin=await fixture(t);assert.equal((await fetch(origin+'/unknown',{headers:{Accept:'application/json'}})).status,404);});
test('unconfigured backend is blocked',async t=>{const origin=await fixture(t);const r=await fetch(origin+'/api/me');assert.equal(r.status,503);assert.equal((await r.json()).error,'backend_not_configured');});
test('encoded traversal cannot disclose workspace files',async t=>{const origin=await fixture(t);assert.equal((await fetch(origin+'/%2e%2e%2fpackage.json')).status,404);});
test('HEAD has correct MIME and no response body',async t=>{const origin=await fixture(t);const r=await fetch(origin+'/assets/index-BU_ZgoWo.js',{method:'HEAD'});assert.equal(r.status,200);assert.match(r.headers.get('Content-Type'),/javascript/);assert.equal(await r.text(),'');});
test('static content rejects writes',async t=>{const origin=await fixture(t);assert.equal((await fetch(origin+'/index.html',{method:'POST',body:'test'})).status,405);});
test('local emulator proxy preserves prefix, method and body',async t=>{
 const upstream=http.createServer((req,res)=>{let body='';req.on('data',b=>body+=b);req.on('end',()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({path:req.url,method:req.method,body}));});});await new Promise(r=>upstream.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>upstream.close(r)));
 const origin=await fixture(t,{apiOrigin:'http://127.0.0.1:'+upstream.address().port+'/demo/us-central1/serverApi'});const r=await fetch(origin+'/api/check',{method:'POST',body:'fixture'});assert.deepEqual(await r.json(),{path:'/demo/us-central1/serverApi/api/check',method:'POST',body:'fixture'});
});

test('Firebase review serves the login shell and blocks writes and unlisted paths', async t => {
  const origin = await fixture(t, { firebaseReview: true });
  const localFetch = fetch;
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected upstream'); });

  const login = await localFetch(origin + '/login', { headers: { Accept: 'text/html' } });
  assert.equal(login.status, 200);
  const csp = login.headers.get('Content-Security-Policy');
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /worker-src 'none'/);
  assert.match(csp, /sandbox allow-scripts allow-same-origin$/);

  for (const pathname of [
    '/api/hello?target=anything', '/api/%6d%65', '/api/events', '/comments/example',
    '/api/me?t=invalid', '/api/me?t=1780000000000&other=1', '/api/me?__t=12345678&__t=87654321',
  ]) {
    assert.equal((await localFetch(origin + pathname)).status, 404);
  }
  assert.equal((await localFetch(origin + '/api/hello', { method: 'POST', body: 'blocked' })).status, 405);
  assert.equal(upstream.mock.callCount(), 0);
});

test('Firebase review accepts both AuthProvider timestamps and strips them before the anonymous request', async t => {
  const origin = await fixture(t, { firebaseReview: true });
  const localFetch = fetch;
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: false }));
  const now = Date.now();
  for (const query of ['t=' + now, '__t=' + now.toString(36)]) {
    const response = await localFetch(origin + '/api/me?' + query);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: false });
  }
  assert.equal(upstream.mock.callCount(), 2);
  for (const call of upstream.mock.calls) {
    assert.equal(call.arguments[0].href, 'https://mcimachala-servidor.web.app/api/me');
  }
});

test('Firebase review verifies real-service probes without forwarding identity', async t => {
  const origin = await fixture(t, { firebaseReview: true });
  const localFetch = fetch;
  const upstream = t.mock.method(globalThis, 'fetch', async (url) => {
    const body = url.pathname === '/api/me' ? { ok: false, ignored: 'synthetic' } : { message: 'hello' };
    return Response.json(body, { headers: { 'Set-Cookie': 'ignored=synthetic', Location: 'https://example.invalid/' } });
  });
  const request = { headers: { Cookie: 'ignored=synthetic', Authorization: 'Bearer synthetic' } };
  const expected = { '/api/hello': { ok: true, project: 'mcimachala-servidor' }, '/api/me': { ok: false } };

  for (const [pathname, body] of Object.entries(expected)) {
    const response = await localFetch(origin + pathname, request);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Set-Cookie'), null);
    assert.equal(response.headers.get('Location'), null);
    assert.deepEqual(await response.json(), body);
  }
  assert.equal(upstream.mock.callCount(), 2);
  for (const [index, call] of upstream.mock.calls.entries()) {
    const [url, options] = call.arguments;
    assert.equal(url.href, 'https://mcimachala-servidor.web.app' + Object.keys(expected)[index]);
    assert.deepEqual(options.headers, { Accept: 'application/json' });
    assert.equal(options.redirect, 'error');
  }
});
