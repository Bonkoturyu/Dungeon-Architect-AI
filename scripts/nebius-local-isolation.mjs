// Until a dedicated contest backend is verified, never forward to a hosted URL.
export function resolveNebiusLocalApiBase(env = process.env) {
  const value = String(env.DAI_NEBIUS_API_BASE ?? '').trim();
  if (!value) return null;
  let url;
  try { url = new URL(value); } catch { throw new Error('Invalid DAI_NEBIUS_API_BASE'); }
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname)
      || !url.port || ['8000', '4173'].includes(url.port) || url.username || url.password || url.pathname !== '/'
      || url.search || url.hash) {
    throw new Error('DAI_NEBIUS_API_BASE must be an explicit loopback HTTP origin with a port');
  }
  return url.origin;
}

export const NEBIUS_LOCAL_API_DISABLED = JSON.stringify({
  ok: false, error: { code: 'NEBIUS_LOCAL_API_NOT_CONFIGURED' },
});


// Only the dedicated loopback UI itself may proxy browser-originating calls.
// Missing Origin is supported for local command-line tests. Do not trust a
// Host header naming an external DNS alias.
export function isNebiusUiApiRequestAllowed(headers) {
  const host = headers?.host;
  const origin = headers?.origin;
  return typeof host === 'string' && /^127\.0\.0\.1:\d+$/.test(host)
    && (origin === undefined || origin === 'http://' + host);
}
