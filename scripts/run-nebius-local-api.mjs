import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { onRequestPost as generate } from '../functions/api/design-intent.js';
import { onRequestPost as edit } from '../functions/api/natural-edit.js';
import { getNebiusConfiguration } from '../packages/cloud-intent/src/nebius-http-transport.js';

const ROUTES = new Map([
  ['/api/design-intent', {handler:generate, maxBytes:16*1024}],
  ['/api/natural-edit', {handler:edit, maxBytes:64*1024}],
]);
export const NEBIUS_LOCAL_API_HOST = '127.0.0.1';
export const NEBIUS_LOCAL_API_PORT = 8788;

function failure(res, status, code) {
  res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
  res.end(JSON.stringify({ok:false,error:{code}}));
}
async function boundedBody(req, limit) {
  const declared=Number(req.headers['content-length'] ?? 0);
  if (Number.isFinite(declared) && declared>limit) {req.resume();return null;}
  const chunks=[]; let size=0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    size+=chunk.length;
    if (size>limit) {req.resume();return null;}
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export function createNebiusLocalApiServer({env=process.env}={}) {
  // Copy only the two contest settings; never forward inherited OpenAI keys.
  const config = getNebiusConfiguration(env);
  const scopedEnv = config
    ? {NEBIUS_API_KEY:config.apiKey,NEBIUS_MODEL:config.model}
    : {};
  return http.createServer(async(req,res)=>{
    if (!/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host??'') || !req.url?.startsWith('/') || req.url.startsWith('//')) return failure(res,400,'REQUEST_INVALID');
    let path;
    try { path=new URL(req.url, 'http://127.0.0.1').pathname; }
    catch { return failure(res,400,'REQUEST_INVALID'); }
    const route=ROUTES.get(path);
    if (!route) return failure(res,404,'API_ROUTE_NOT_FOUND');
    if (req.method!=='POST') return failure(res,405,'METHOD_NOT_ALLOWED');
    // Browser UI uses a same-origin loopback proxy; direct browser cross-origin
    // or credential-bearing requests must not start billable work.
    if (req.headers.origin) return failure(res,403,'ORIGIN_NOT_ALLOWED');
    const controller = new AbortController();
    res.once('close',()=>{if(!res.writableFinished)controller.abort();});
    try {
      const body=await boundedBody(req,route.maxBytes);
      if (body===null) return failure(res,400,'REQUEST_INVALID');
      if (controller.signal.aborted) return;
      const request = new Request('http://127.0.0.1'+path,{
        method:'POST',headers:{'content-type':req.headers['content-type']??'application/json'},
        body,signal:controller.signal,
      });
      const response = await route.handler({request,env:scopedEnv});
      const bytes=Buffer.from(await response.arrayBuffer());
      if(controller.signal.aborted)return;
      res.writeHead(response.status,{
        'content-type':response.headers.get('content-type')??'application/json; charset=utf-8',
        'cache-control':'no-store','x-content-type-options':'nosniff',
      });
      res.end(bytes);
    } catch {
      if(!res.destroyed&&!res.headersSent)failure(res,502,'LOCAL_NEBIUS_API_FAILED');
    }
  });
}
export function startNebiusLocalApi({env=process.env}={}) {
  const port=Number(env.DAI_NEBIUS_LOCAL_API_PORT??NEBIUS_LOCAL_API_PORT);
  if(!Number.isInteger(port)||port<1024||port>65535||[8000,8011,4173,4174].includes(port))throw new Error('Choose a dedicated API port');
  const server=createNebiusLocalApiServer({env});
  server.listen(port,NEBIUS_LOCAL_API_HOST,()=>{
    console.log('Nebius local API: http://'+NEBIUS_LOCAL_API_HOST+':'+port);
    console.log(getNebiusConfiguration(env)?'Nebius configuration present; requests may consume API usage.':'Nebius inference disabled (missing config).');
  });
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)startNebiusLocalApi();
