import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import http from 'node:http';
import {createNebiusLocalApiServer} from '../../scripts/run-nebius-local-api.mjs';

async function run(t,env) {
  const server=createNebiusLocalApiServer({env});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);}));
  return 'http://127.0.0.1:'+server.address().port;
}
test('local server routes actual handlers, ignores inherited legacy key and uses offline fallback',async t=>{
  const root=await run(t,{OPENAI_API_KEY:'test-secret'});
  const generate=await fetch(root+'/api/design-intent',{method:'POST',body:JSON.stringify({prompt:'A short dungeon'})});
  assert.equal(generate.status,200);
  const g=await generate.json();
  assert.equal(g.selectedProvider,'fallback');
  const edit=await fetch(root+'/api/natural-edit',{method:'POST',body:'{}'});
  assert.equal(edit.status,503); assert.equal((await edit.json()).error.code,'PROVIDER_NOT_CONFIGURED');
});
test('loopback backend rejects unknown, wrong-method, cross-origin and oversized requests before provider',async t=>{
  const root=await run(t,{});
  assert.equal((await fetch(root+'/api/unknown',{method:'POST',body:'{}'})).status,404);
  assert.equal((await fetch(root+'/api/design-intent')).status,405);
  assert.equal((await fetch(root+'/api/design-intent',{method:'POST',headers:{origin:'https://external.invalid'},body:'{}'})).status,403);
  assert.equal((await fetch(root+'/api/design-intent',{method:'POST',body:'x'.repeat(16*1024+1)})).status,400);
});

test('actual chunked oversized request returns 400 without resetting the connection',async t=>{
  const root=await run(t,{});
  const result=await new Promise((resolve,reject)=>{
    const request=http.request(root+'/api/design-intent',{method:'POST',headers:{'transfer-encoding':'chunked'}},response=>{
      const chunks=[]; response.on('data',chunk=>chunks.push(chunk));
      response.on('end',()=>resolve({status:response.statusCode,body:JSON.parse(Buffer.concat(chunks))}));
    });
    request.on('error',reject);
    request.write('x'.repeat(16000));request.end('x'.repeat(1000));
  });
  assert.equal(result.status,400);
  assert.equal(result.body.error.code,'REQUEST_INVALID');
});
