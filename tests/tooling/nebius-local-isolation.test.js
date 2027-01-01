import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolveNebiusLocalApiBase } from '../../scripts/nebius-local-isolation.mjs';

test('legacy production proxy variables never select an upstream', () => {
  assert.equal(resolveNebiusLocalApiBase({ DAI_LOCAL_API_BASE: 'https://dungeon-architect-ai.pages.dev', DAI_PUBLIC_URL: 'https://dungeon-architect-ai.pages.dev' }), null);
});
test('dedicated loopback configuration only', () => {
  assert.equal(resolveNebiusLocalApiBase({ DAI_NEBIUS_API_BASE: 'http://127.0.0.1:8788' }), 'http://127.0.0.1:8788');
  for (const value of ['https://dungeon-architect-ai.pages.dev', 'https://hackathon-nebius-2027.dungeon-architect-ai.pages.dev', 'https://example.com', 'http://localhost:8788', 'http://127.0.0.1', 'http://127.0.0.1:8000', 'http://127.0.0.1:4173', 'http://127.0.0.1:8788/path', 'http://a@127.0.0.1:8788', 'http://127.0.0.1:8788/?token=x']) {
    assert.throws(() => resolveNebiusLocalApiBase({ DAI_NEBIUS_API_BASE: value }), /loopback/);
  }
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server.address().port;
}
async function launch(t, overrides) {
  const probe = http.createServer();
  const port = await listen(probe);
  await new Promise(resolve => probe.close(resolve));
  const env = { ...process.env, DAI_NEBIUS_API_BASE: '', DAI_NEBIUS_LOCAL_UI_PORT: String(port), ...overrides };
  const child = spawn(process.execPath, ['scripts/run-local-ui.mjs'], { env, stdio: ['ignore','pipe','pipe'], windowsHide: true });
  const exit = new Promise(resolve => child.once('exit', resolve));
  t.after(async () => { if (child.exitCode === null) child.kill(); await exit; });
  const root = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 70; i++) {
    try { await fetch(root + '/api/__readiness'); return root; } catch {}
    if (child.exitCode !== null) break;
    await delay(50);
  }
  throw new Error('Dedicated UI did not start');
}
test('actual UI proxy disables AI routes by default even with legacy variables set', async t => {
  let calls = 0;
  const legacy = http.createServer((_req,res) => { calls++; res.end('unexpected'); });
  const legacyPort = await listen(legacy);
  t.after(() => new Promise(resolve => legacy.close(resolve)));
  const root = await launch(t, { DAI_LOCAL_API_BASE: 'http://127.0.0.1:' + legacyPort, DAI_PUBLIC_URL: 'http://127.0.0.1:' + legacyPort });
  for (const path of ['/api/design-intent', '/api/natural-edit']) {
    const result = await fetch(root+path, {method:'POST',body:'{}'});
    assert.equal(result.status, 503);
    assert.equal((await result.json()).error.code, 'NEBIUS_LOCAL_API_NOT_CONFIGURED');
  }
  assert.equal(calls, 0);
});
test('actual UI proxy forwards only to explicitly selected local backend and never follows redirects', async t => {
  let calls = 0, redirectCalls = 0;
  const redirect = http.createServer((_req,res) => {redirectCalls++; res.end('unexpected');});
  const redirectPort = await listen(redirect);
  t.after(() => new Promise(resolve => redirect.close(resolve)));
  const backend = http.createServer((req,res) => {
    calls++;
    if (req.url === '/api/natural-edit') { res.writeHead(302,{location:'http://127.0.0.1:'+redirectPort}); res.end(); }
    else {res.writeHead(200, {'content-type':'application/json'}); res.end(JSON.stringify({ok:true}));}
  });
  const backendPort = await listen(backend);
  t.after(() => new Promise(resolve => backend.close(resolve)));
  const root = await launch(t,{DAI_NEBIUS_API_BASE:'http://127.0.0.1:'+backendPort});
  const foreign = await fetch(root+'/api/design-intent',{method:'POST',headers:{origin:'https://external.invalid'},body:'{}'});
  assert.equal(foreign.status,403);
  assert.equal(calls,0);
  const ok = await fetch(root+'/api/design-intent',{method:'POST',headers:{origin:root},body:'{}'});
  assert.equal(ok.status,200);
  assert.deepEqual(await ok.json(),{ok:true});
  const blocked = await fetch(root+'/api/natural-edit',{method:'POST',body:'{}'});
  assert.equal(blocked.status,502);
  assert.equal(calls,2);
  assert.equal(redirectCalls,0);
});
