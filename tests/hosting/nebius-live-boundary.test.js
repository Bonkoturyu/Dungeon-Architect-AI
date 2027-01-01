import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onRequestPost as generate } from '../../functions/api/design-intent.js';
import { onRequestPost as edit } from '../../functions/api/natural-edit.js';
import { DEFAULT_DESIGN_INTENT } from '../../packages/intent/src/design-intent.js';
const MODEL = 'openai/gpt-oss-120b';
const ENV = { NEBIUS_API_KEY: 'test-nebius-key', NEBIUS_MODEL: MODEL, OPENAI_API_KEY: 'test-old-key-must-never-use' };
const INTENT = { ...DEFAULT_DESIGN_INTENT, tension: 0.8 };
const ROOM = { intent: INTENT, roomRequests: [], difficulty: 'hard', warnings: [] };
const CONTEXT = {
  rooms:[
    {id:'room-start',x:0,z:0,width:8,depth:8},
    {id:'room-goal',x:12,z:0,width:8,depth:8},
  ],
  entities:[{id:'treasure-1',type:'treasure',roomId:'room-start'}, {id:'goal-1',type:'goal',roomId:'room-goal'}],
  corridors:[{id:'corridor-1',fromRoomId:'room-start',toRoomId:'room-goal',width:3,kind:'manual',fromSide:'east',toSide:'west'}],
};
const EDIT = { type:'move-entity', entityId:'treasure-1', roomId:'room-goal', x:null,z:null,width:null,depth:null,entityType:null,corridorId:null,fromRoomId:null,toRoomId:null,fromSide:null,toSide:null };
function request(body, path = 'design-intent') {
  return new Request('https://example.test/api/'+path, {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
}
function completed(value, options = {}) {
  return {id:'mock-chat-id',object:'chat.completion',model:MODEL,choices:[{index:0,message:{role:'assistant',content:JSON.stringify(value)},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:30,total_tokens:130},...options};
}
function mock(t, replies) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push({url,options,body:JSON.parse(options.body)});
    assert.equal(url,'https://api.tokenfactory.nebius.com/v1/chat/completions');
    assert.equal(options.method,'POST');
    assert.equal(options.redirect,'error');
    assert.equal(new Headers(options.headers).get('authorization'),'Bearer test-nebius-key');
    const r = replies[Math.min(calls.length-1,replies.length-1)];
    if (r.throw) throw new Error('private synthetic provider failure');
    return new Response(JSON.stringify(r.body??{}),{status:r.status??200,headers:r.headers??{}});
  });
  return calls;
}
test('default deployed Generate handler directly uses Nebius JSON schema and reports actual provider', async t => {
  const calls=mock(t,[{body:completed(INTENT)}]);
  const res=await generate({request:request({prompt:'A fair dungeon.'}),env:ENV});
  assert.equal(res.status,200);
  const data=await res.json();
  assert.equal(data.selectedProvider,'cloud');
  assert.deepEqual(data.intent,INTENT);
  assert.equal(data.meta.provider,'nebius');
  assert.equal(data.meta.model,MODEL);
  assert.deepEqual(data.meta.usage,{inputTokens:100,outputTokens:30,totalTokens:130});
  assert.equal(calls.length,1);
  const payload=calls[0].body;
  assert.equal(payload.model,MODEL);
  assert.equal(payload.response_format.type,'json_schema');
  assert.equal(payload.response_format.json_schema.name,'design_intent_v1');
  assert.equal(payload.messages[1].content,'A fair dungeon.');
  assert.equal(payload.max_tokens,4096);
  for (const unsupported of ['store','reasoning','text','input','instructions','max_output_tokens','tools']) assert.equal(unsupported in payload,false);
  assert.equal(JSON.stringify(data).includes(ENV.NEBIUS_API_KEY),false);
});
test('default room extraction keeps whole contract and structured schema', async t => {
  const calls=mock(t,[{body:completed(ROOM)}]);
  const res=await generate({request:request({prompt:'A difficult dungeon.',includeRoomRequests:true}),env:ENV});
  const data=await res.json();
  assert.equal(data.meta.provider,'nebius');
  for(const key of ['intent','roomRequests','difficulty','warnings']) assert.deepEqual(data[key],ROOM[key]);
  assert.equal(calls[0].body.response_format.json_schema.name,'room_design_v1');
});
test('default Edit handler directly uses Nebius and preserves validated single command', async t => {
  const calls=mock(t,[{body:completed(EDIT)}]);
  const res=await edit({request:request({prompt:'Move treasure to goal',context:CONTEXT},'natural-edit'),env:ENV});
  assert.equal(res.status,200);
  const data=await res.json();
  assert.deepEqual(data.command,{type:'move-entity',entityId:'treasure-1',roomId:'room-goal'});
  assert.equal(data.meta.provider,'nebius');
  assert.deepEqual(JSON.parse(calls[0].body.messages[1].content).context,CONTEXT);
  assert.equal(calls[0].body.response_format.json_schema.name,'edit_command_v3_single_safe_command');
});
test('old OpenAI key or missing model does not send any external traffic', async t => {
  const calls=mock(t,[]);
  for(const env of [{OPENAI_API_KEY:'old'},{NEBIUS_API_KEY:'test-nebius-key'},{NEBIUS_MODEL:MODEL},{NEBIUS_API_KEY:'  ',NEBIUS_MODEL:MODEL}]){
    const a=await generate({request:request({prompt:'dungeon'}),env});
    assert.equal((await a.json()).selectedProvider,'fallback');
    const b=await edit({request:request({prompt:'edit',context:CONTEXT},'natural-edit'),env});
    assert.equal(b.status,503);
  }
  assert.equal(calls.length,0);
});
for(const [name,reply,status] of [
  ['incomplete',{body:completed(EDIT,{choices:[{message:{role:'assistant',content:JSON.stringify(EDIT)},finish_reason:'length'}]})},422],
  ['refusal',{body:completed(EDIT,{choices:[{message:{role:'assistant',refusal:'private refusal',content:JSON.stringify(EDIT)},finish_reason:'stop'}]})},422],
  ['invalid JSON',{body:completed(EDIT,{choices:[{message:{role:'assistant',content:'not-json'},finish_reason:'stop'}]})},422],
  ['multiple candidates',{body:completed(EDIT,{choices:[...completed(EDIT).choices,...completed(EDIT).choices]})},422],
  ['missing model',{body:completed(EDIT,{model:null})},422],
  ['wrong model',{body:completed(EDIT,{model:'test/incorrect-model'})},422],
  ['401',{status:401,body:{error:{message:'private secret'}}},502],
  ['429',{status:429},429],
  ['500',{status:500},502],
  ['network failure',{throw:true},502]
]){
  test('Edit rejects '+name+' without a usable command or secret exposure',async t=>{
    const calls=mock(t,[reply]);
    const res=await edit({request:request({prompt:'move treasure',context:CONTEXT},'natural-edit'),env:ENV});
    assert.equal(res.status,status);
    const data=await res.json();
    assert.equal(data.ok,false);
    assert.equal('command' in data,false);
    assert.equal(JSON.stringify(data).includes('private'),false);
    assert.equal(calls.length,1);
  });
}
