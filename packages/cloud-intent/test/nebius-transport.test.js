import test from 'node:test';
import assert from 'node:assert/strict';
import { createNebiusHttpTransport, getNebiusConfiguration } from '../src/nebius-http-transport.js';
import { createOpenAIIntentRequest } from '../src/cloud-intent-adapter.js';

const config={apiKey:'test-only',model:'openai/gpt-oss-120b'};
const request=createOpenAIIntentRequest('Synthetic safe input');
test('reject malformed local config before any fetch',()=>{
  assert.equal(getNebiusConfiguration({NEBIUS_API_KEY:'x',NEBIUS_MODEL:'https://example.test?key=secret'}),null);
  assert.throws(()=>createNebiusHttpTransport({...config,model:''}));
  assert.throws(()=>createNebiusHttpTransport({...config,timeoutMs:0}));
});
test('already cancelled request never reaches fetch',async()=>{
  const controller=new AbortController(); controller.abort();
  const transport=createNebiusHttpTransport({...config,fetchImpl:()=>assert.fail('must not call fetch')});
  await assert.rejects(transport(request,{signal:controller.signal}),{name:'AbortError'});
});
test('timeout aborts HTTP transport without an alternate request', async()=>{
  let calls=0, aborted=false;
  const keepAlive=setInterval(()=>{},1000);
  try {
    const transport=createNebiusHttpTransport({...config,timeoutMs:15,fetchImpl:async(_url,{signal})=>{
      calls++;
      return new Promise((_, reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(signal.reason);},{once:true}));
    }});
    await assert.rejects(transport(request),{name:'TimeoutError'});
    assert.equal(aborted,true); assert.equal(calls,1);
  } finally {clearInterval(keepAlive);}
});
test('parent abort propagates to provider while in flight', async()=>{
  let calls=0; const controller=new AbortController();
  const transport=createNebiusHttpTransport({...config,fetchImpl:async(_url,{signal})=>{
    calls++;
    return new Promise((_, reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
  }});
  const pending=transport(request,{signal:controller.signal});
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(calls,1);
});
