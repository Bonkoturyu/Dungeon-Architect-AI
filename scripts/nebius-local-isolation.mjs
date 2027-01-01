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
