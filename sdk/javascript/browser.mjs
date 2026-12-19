// This module talks only to the application's session endpoint. No runtime key.
export function createBrowserClient({ endpoint = '/api/experiments', timeoutMs = 3000, fetch: send = globalThis.fetch } = {}) {
  if (typeof endpoint !== 'string' || !/^\/(?!\/)/.test(endpoint) || /[\\\s?#]/.test(endpoint)) {
    throw new TypeError('Use a same-origin endpoint path');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) throw new TypeError('Invalid timeout');
  const pending = new Map();
  async function post(message) {
    const res = await send(endpoint, {
      method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message),
      signal: AbortSignal.timeout(timeoutMs), cache: 'no-store'
    });
    if (!res.ok) throw new Error('Experiment route HTTP ' + res.status);
    return res.json();
  }
  function assign(experimentId) {
    if (!Number.isSafeInteger(experimentId) || experimentId < 1) throw new TypeError('Invalid experiment ID');
    if (!pending.has(experimentId)) {
      const request = post({ action: 'assign', experimentId }).then(value => {
        if (value?.experimentId !== experimentId || typeof value.key !== 'string' || !value.key ||
            typeof value.reference !== 'string' || !value.reference) throw new Error('Invalid browser assignment');
        return Object.freeze({ experimentId, key: value.key, reference: value.reference });
      }).finally(() => pending.delete(experimentId));
      pending.set(experimentId, request);
    }
    return pending.get(experimentId);
  }
  async function expose({ experimentId, reference }) {
    if (!Number.isSafeInteger(experimentId) || experimentId < 1 || !reference || typeof reference !== 'string') {
      throw new TypeError('Expected a browser assignment');
    }
    return post({ action: 'expose', experimentId, reference });
  }
  return Object.freeze({ assign, expose });
}
