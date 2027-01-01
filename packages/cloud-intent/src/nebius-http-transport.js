/**
 * Nebius Chat Completions wire adapter for the existing validated structured
 * request/response contract. No SDK, alternate endpoint or provider fallback.
 */
export const NEBIUS_CHAT_COMPLETIONS_ENDPOINT =
  'https://api.tokenfactory.nebius.com/v1/chat/completions';

export function getNebiusConfiguration(env) {
  const apiKey = typeof env?.NEBIUS_API_KEY === 'string' ? env.NEBIUS_API_KEY.trim() : '';
  const model = typeof env?.NEBIUS_MODEL === 'string' ? env.NEBIUS_MODEL.trim() : '';
  return apiKey && /^[a-zA-Z0-9._:\/-]{1,160}$/.test(model) ? {apiKey, model} : null;
}

function toChatRequest(request, model) {
  const format = request?.text?.format;
  if (typeof request?.instructions !== 'string' || typeof request?.input !== 'string'
    || !Number.isSafeInteger(request.max_output_tokens) || request.max_output_tokens < 1
    || format?.type !== 'json_schema' || typeof format.name !== 'string'
    || !format.schema || typeof format.schema !== 'object' || Array.isArray(format.schema)) {
    throw new TypeError('Invalid structured inference request');
  }
  // Nebius documents providing the schema in both the system prompt and the
  // response format. No Responses-only flags are passed to Chat Completions.
  return {
    model,
    messages: [
      { role: 'system', content: request.instructions + '\nReturn exactly one JSON value matching this schema:\n' + JSON.stringify(format.schema) },
      { role: 'user', content: request.input },
    ],
    max_tokens: request.max_output_tokens,
    response_format: { type:'json_schema', json_schema:{name:format.name, strict:true, schema:format.schema} },
  };
}

function normalizeChatResponse(body, expectedModel) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (body.error) return { error: { message: 'Nebius returned a provider error.' } };
  // One complete assistant choice is required. Never parse partial JSON,
  // reasoning text, tool calls, or refusal content as instructions.
  if (!Array.isArray(body.choices) || body.choices.length !== 1 ||
    typeof body.model !== 'string' || body.model !== expectedModel) {
    return { status: 'incomplete' };
  }
  const choice = body.choices[0];
  const message = choice?.message;
  if (message?.refusal) {
    return { status: 'completed', output: [{content:[{type:'refusal',refusal:'Provider refused the request.'}]}] };
  }
  if (choice?.finish_reason !== 'stop' || message?.role !== 'assistant'
    || message.tool_calls?.length || typeof message?.content !== 'string' || !message.content.trim()) {
    return { status: 'incomplete' };
  }
  const usage = body.usage;
  return {
    status:'completed',
    id: typeof body.id === 'string' ? body.id : null,
    model:body.model,
    output_text:message.content,
    usage: usage && typeof usage === 'object' ? {
      input_tokens:usage.prompt_tokens, output_tokens:usage.completion_tokens, total_tokens:usage.total_tokens,
    } : null,
  };
}

export function createNebiusHttpTransport({
  apiKey, model, fetchImpl = globalThis.fetch, timeoutMs = 15000,
} = {}) {
  const config = getNebiusConfiguration({NEBIUS_API_KEY:apiKey, NEBIUS_MODEL:model});
  if (!config || typeof fetchImpl !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) {
    throw new TypeError('Nebius transport configuration is invalid');
  }
  return async function nebiusTransport(request, {signal} = {}) {
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal,timeout]) : timeout;
    combined.throwIfAborted();
    const response = await fetchImpl(NEBIUS_CHAT_COMPLETIONS_ENDPOINT, {
      method:'POST',
      headers:{'content-type':'application/json', authorization:'Bearer '+config.apiKey},
      body:JSON.stringify(toChatRequest(request,config.model)),
      redirect:'error',
      signal:combined,
    });
    let raw=null;
    try { raw=await response.json(); }
    catch { combined.throwIfAborted(); }
    combined.throwIfAborted();
    return {
      ok:response.ok===true,
      status:Number.isInteger(response.status)?response.status:0,
      retryAfter:response.headers?.get?.('retry-after')??null,
      body:response.ok===true?normalizeChatResponse(raw,config.model):null,
    };
  };
}
