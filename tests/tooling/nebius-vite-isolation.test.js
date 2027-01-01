import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createServer } from 'vite';

async function listener(t, handler) {
  const server = http.createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return 'http://127.0.0.1:' + server.address().port;
}
async function vite(t, env) {
  const keys = ['DAI_NEBIUS_API_BASE', 'DAI_PUBLIC_URL', 'DAI_LOCAL_API_BASE'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) process.env[key] = env[key] ?? '';
  let server;
  try {
    server = await createServer({ configFile: 'scripts/start-local.config.mjs', server: { host: '127.0.0.1', port: 0, strictPort: true, hmr: false } });
    await server.listen();
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
  t.after(async () => { await server.close(); });
  return 'http://127.0.0.1:' + server.httpServer.address().port;
}

test('Vite preview blocks both inference routes with legacy variables set', async t => {
  let legacyCalls = 0;
  const legacy = await listener(t, (_req,res) => { legacyCalls++; res.end('unexpected'); });
  const root = await vite(t, { DAI_PUBLIC_URL: legacy, DAI_LOCAL_API_BASE: legacy });
  for (const path of ['/api/design-intent','/api/natural-edit']) {
    const res = await fetch(root+path,{method:'POST',body:'{}'});
    assert.equal(res.status,503);
    assert.equal((await res.json()).error.code,'NEBIUS_LOCAL_API_NOT_CONFIGURED');
  }
  assert.equal(legacyCalls,0);
});

test('Vite preview forwards to dedicated loopback and blocks redirect', async t => {
  let redirectCalls = 0;
  const redirect = await listener(t, (_req,res) => { redirectCalls++; res.end('unexpected'); });
  let calls = 0;
  const backend = await listener(t, (req,res) => {
    calls++;
    assert.equal(req.headers.origin,undefined);
    if (req.url === '/api/natural-edit') { res.writeHead(302,{location:redirect}); res.end(); }
    else { res.writeHead(200,{'content-type':'application/json'}); res.end('{"ok":true}'); }
  });
  const root = await vite(t, { DAI_NEBIUS_API_BASE: backend });
  const foreign = await fetch(root+'/api/design-intent',{method:'POST',headers:{origin:'https://external.invalid'},body:'{}'});
  assert.equal(foreign.status,403);
  assert.equal(calls,0);
  const ok = await fetch(root+'/api/design-intent',{method:'POST',headers:{origin:root},body:'{}'});
  assert.equal(ok.status,200);
  assert.deepEqual(await ok.json(),{ok:true});
  const blocked = await fetch(root+'/api/natural-edit',{method:'POST',body:'{}'});
  assert.equal(blocked.status,502);
  assert.equal(blocked.headers.get('location'),null);
  assert.equal(calls,2);
  assert.equal(redirectCalls,0);
});
