// This module talks only to the application's session endpoint. No runtime key.
function transport({ endpoint = '/api/experiments', timeoutMs = 3000, fetch: send = globalThis.fetch } = {}) {
  if (typeof endpoint !== 'string' || !/^\/(?!\/)/.test(endpoint) || /[\\\s?#]/.test(endpoint)) {
    throw new TypeError('Use a same-origin endpoint path');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) throw new TypeError('Invalid timeout');
  return async function post(message) {
    const res = await send(endpoint, {
      method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'error',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(message),
      signal: AbortSignal.timeout(timeoutMs), cache: 'no-store', keepalive: message.action !== 'assign'
    });
    if (!res.ok) throw new Error('Experiment route HTTP ' + res.status);
    return res.json();
  };
}

export function createBrowserClient(options) {
  const post = transport(options);
  const pending = new Map();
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

// A page-scoped assignment. Explicit display and success hooks keep business
// actions independent from telemetry, even when completion races the exposure.
export async function chooseExperience(options) {
  try {
    const post = transport(options);
    const match = await post({ action: 'assign' });
    if (!match || typeof match.key !== 'string' || !match.key ||
        typeof match.reference !== 'string' || !match.reference) return null;
    const { key, reference } = match;
    async function report(action) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return (await post({ action, reference }))?.ok === true;
        } catch {
          // Events are idempotent. Retry once without replaying the user's action.
        }
      }
      return false;
    }
    let exposure, conversion;
    function shown() {
      exposure ??= report('expose').then(ok => {
        if (!ok) exposure = undefined;
        return ok;
      });
      return exposure;
    }
    function completed() {
      if (!exposure) return Promise.resolve(false);
      conversion ??= exposure.then(ok => ok && report('convert')).then(ok => {
        if (!ok) conversion = undefined;
        return ok;
      });
      return conversion;
    }
    return Object.freeze({ key, shown, completed });
  } catch {
    return null;
  }
}
