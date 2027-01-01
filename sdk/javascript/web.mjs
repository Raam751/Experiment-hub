import runtime from './runtime.cjs';

const utf8 = new TextEncoder();
const lifetime = 30 * 24 * 60 * 60;
function reply(status, data = null, cookie) {
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' };
  if (cookie) headers['Set-Cookie'] = cookie;
  return new Response(JSON.stringify(data), { status, headers });
}

async function readMessage(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '', size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    size += value.byteLength;
    if (size > 512) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

// One route per experiment. Bind the random browser ID and the exact variant
// to this site and test. No visitor IDs or variant IDs accepted from the UI.
export function createWebHandler({ baseUrl, apiKey, experimentId, keys, trafficPercent = 100,
  allowClientConversion = false, timeoutMs = 1500, fetch: send = globalThis.fetch }) {
  runtime.checkId(experimentId);
  if (!Array.isArray(keys) || !keys.length || keys.some(k => typeof k !== 'string' || !/^[\w-]{1,120}$/.test(k)))
    throw new TypeError('Configure the supported keys');
  if (!Number.isFinite(trafficPercent) || trafficPercent < 0 || trafficPercent > 100)
    throw new TypeError('Invalid traffic percentage');
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new TypeError('Missing server key');
  const allowed = new Set(keys);
  const cookie = '__Host-eh-' + experimentId;
  // Older edge runtimes do not implement Request.cache. These are POSTs.
  const hub = runtime.createExperimentHub({ baseUrl, apiKey, timeoutMs, retries: 0,
    fetch: (url, { cache, ...init }) => send(url, { ...init, redirect: 'manual' }) });
  let signingKey;
  return async function handle(request) {
    const origin = new URL(request.url).origin;
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('Origin') !== origin || !origin.startsWith('https://')) return reply(403);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reply(415);
    const input = await readMessage(request).catch(() => null);
    const action = input?.action;
    if (!['assign', 'expose', 'convert'].includes(action) ||
        Object.keys(input).some(k => k !== 'action' && k !== 'reference')) return reply(400);
    if (action === 'convert' && allowClientConversion !== true) return reply(403);
    try {
      signingKey ??= crypto.subtle.importKey('raw', utf8.encode(apiKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
      const key = await signingKey;
      const encode = payload => utf8.encode(['eh-web-v1', origin, experimentId, payload].join('|'));
      const value = (request.headers.get('Cookie') || '').split(/;\s*/).find(s => s.startsWith(cookie + '='))?.slice(cookie.length + 1);
      let visitorId, variantId, mapping, reference;
      const now = Math.floor(Date.now() / 1000);
      if (value) {
        const [payload, tag, extra] = value.split('.');
        if (extra === undefined && /^[A-Za-z0-9+/]{43}=$/.test(tag) &&
            await crypto.subtle.verify('HMAC', key, Uint8Array.from(atob(tag), c => c.charCodeAt(0)), encode(payload))) {
          const [id, variant, label, expires] = payload.split(':');
          if (Number(expires) > now) {
            visitorId = id;
            variantId = Number(variant);
            mapping = label;
            reference = tag;
          }
        }
      }
      if (action !== 'assign') {
        if (!visitorId || !variantId || !allowed.has(mapping) || input.reference !== reference) return reply(409);
        const match = { experimentId, visitorId, variantId };
        // ExperimentHub rejects conversions without a matching exposure.
        await (action === 'expose' ? hub.expose(match) : hub.convert(match));
        return reply(200, { ok: true });
      }
      if (!trafficPercent) return reply(200);
      visitorId ??= crypto.randomUUID();
      const sampled = parseInt(visitorId.slice(0, 8), 16) / 2 ** 32 < trafficPercent / 100;
      if (!sampled && reference && !variantId) return reply(200);
      const match = sampled ? await hub.assign(experimentId, visitorId) : null;
      if (match && !allowed.has(match.key)) return reply(200);
      if (match && variantId === match.variantId && mapping === match.key) {
        return reply(200, { key: mapping, reference });
      }
      const payload = [visitorId, match?.variantId || 0, match?.key || '', now + lifetime].join(':');
      const tag = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, encode(payload)))));
      return reply(200, match && { key: match.key, reference: tag },
        cookie + '=' + payload + '.' + tag + '; Path=/; Max-Age=' + lifetime + '; Secure; HttpOnly; SameSite=Lax');
    } catch {
      return reply(503);
    }
  };
}
