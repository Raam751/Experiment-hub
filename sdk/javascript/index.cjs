'use strict';
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

class ExperimentHubError extends Error {
  constructor(message, status = 0, retryable = false) {
    super(message);
    this.name = 'ExperimentHubError';
    this.status = status;
    this.retryable = retryable;
  }
}

function checkId(id) {
  if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('Expected a positive integer ID');
}

function checkVisitor(id) {
  if (typeof id !== 'string' || !id.trim() || id.length > 255) {
    throw new TypeError('Use a stable visitor ID of 1–255 characters');
  }
}

function event({ assignment, type }) {
  const { experimentId, variantId, visitorId } = assignment;
  checkId(experimentId);
  checkId(variantId);
  checkVisitor(visitorId);
  if (type !== 'exposure' && type !== 'conversion') throw new TypeError('Invalid event type');
  return { experiment_id: experimentId, variant_id: variantId, user_id: visitorId, type };
}

function createExperimentHub({ baseUrl, apiKey = '', timeoutMs = 2000, retries = 1, fetch: send = globalThis.fetch }) {
  const url = new URL(baseUrl);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError('Use an HTTP(S) API base URL without credentials, query or fragment');
  }
  if (typeof apiKey !== 'string' || /[\r\n]/.test(apiKey)) throw new TypeError('Invalid API key');
  if (apiKey && url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new TypeError('Use HTTPS for a remote API with a runtime key');
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000 ||
      !Number.isInteger(retries) || retries < 0 || retries > 3 || typeof send !== 'function') {
    throw new TypeError('Expected a fetch function, timeoutMs of 1–120000 and retries of 0–3');
  }
  const base = url.href.replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  async function post(path, input) {
    const body = JSON.stringify(input);
    for (let attempt = 0; ; attempt++) {
      const signal = AbortSignal.timeout(timeoutMs);
      try {
        const response = await send(base + path, {
          method: 'POST', headers: { ...headers }, body, signal, redirect: 'error', cache: 'no-store'
        });
        if (!response.ok) {
          const status = response.status;
          await response.body?.cancel().catch(() => {});
          throw new ExperimentHubError('ExperimentHub HTTP ' + status, status,
            status === 408 || status === 429 || status >= 500);
        }
        return await response.json();
      } catch (cause) {
        // Don't copy upstream bodies, request headers or visitor data into errors.
        let error = cause;
        if (!(cause instanceof ExperimentHubError)) {
          if (cause instanceof SyntaxError) throw new ExperimentHubError('Invalid response JSON');
          error = new ExperimentHubError(signal.aborted ? 'ExperimentHub timed out' : 'ExperimentHub unreachable', 0, true);
        }
        if (!error.retryable || attempt >= retries) throw error;
        await delay(100 * (2 ** attempt) + Math.random() * 50);
      }
    }
  }

  async function assign(experimentId, visitorId) {
    checkId(experimentId);
    checkVisitor(visitorId);
    const data = await post('/experiments/' + experimentId + '/assign', { user_id: visitorId });
    const variant = data?.variant;
    if (data?.experimentId !== experimentId || data.userId !== visitorId ||
        !Number.isSafeInteger(variant?.id) || variant.id < 1 || typeof variant.is_control !== 'boolean' ||
        typeof variant.implementation_key !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(variant.implementation_key)) {
      throw new ExperimentHubError('Invalid assignment response');
    }
    return Object.freeze({ experimentId, visitorId, variantId: variant.id,
      key: variant.implementation_key, isControl: variant.is_control });
  }

  async function trackBatch(events) {
    if (!Array.isArray(events) || !events.length || events.length > 500) {
      throw new TypeError('Send between 1 and 500 events');
    }
    const payload = Array.from(events, event);
    const result = await post('/events', payload.length === 1 ? payload[0] : payload);
    if (result?.accepted !== payload.length || !Number.isInteger(result.inserted) || result.inserted < 0 ||
        result.inserted > payload.length || result.duplicates !== payload.length - result.inserted) {
      throw new ExperimentHubError('Invalid event receipt');
    }
    return result;
  }

  return Object.freeze({
    assign, trackBatch,
    expose: assignment => trackBatch([{ assignment, type: 'exposure' }]),
    convert: assignment => trackBatch([{ assignment, type: 'conversion' }])
  });
}

// The application supplies a private, persistent session and a trusted visitor ID.
// Only an opaque reference and render key cross the browser boundary.
function createSessionBridge(hub, experiments) {
  const allowed = new Map();
  for (const [id, keys] of Object.entries(experiments)) {
    checkId(Number(id));
    if (String(Number(id)) !== id || !Array.isArray(keys) || !keys.length ||
        keys.some(key => typeof key !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(key))) {
      throw new TypeError('Configure the supported keys for each experiment');
    }
    allowed.set(Number(id), new Set(keys));
  }

  function lookup(session, visitorId, experimentId) {
    checkVisitor(visitorId);
    if (!allowed.has(experimentId)) throw new ExperimentHubError('Unknown experiment', 404);
    const saved = session.experimentHub?.[experimentId];
    if (saved?.assignment?.visitorId !== visitorId || !allowed.get(experimentId).has(saved.assignment.key)) return null;
    return saved;
  }

  async function handle(session, visitorId, message) {
    const { action, experimentId, reference } = message ?? {};
    const saved = lookup(session, visitorId, experimentId);
    if (action === 'assign') {
      const assignment = await hub.assign(experimentId, visitorId);
      if (!allowed.get(experimentId).has(assignment.key)) {
        throw new ExperimentHubError('No matching experience', 409);
      }
      const entries = session.experimentHub ??= {};
      const previous = lookup(session, visitorId, experimentId);
      if (previous?.assignment.variantId !== assignment.variantId || previous.assignment.key !== assignment.key) {
        entries[experimentId] = { assignment, reference: randomUUID(), exposed: false };
      }
      return { experimentId, key: assignment.key, reference: entries[experimentId].reference };
    }
    if (action !== 'expose') throw new ExperimentHubError('Unknown browser action', 400);
    if (!saved || reference !== saved.reference) throw new ExperimentHubError('Stale assignment', 409);
    const receipt = await hub.expose(saved.assignment);
    saved.exposed = true;
    return receipt;
  }

  // Only the application server decides when an outcome has succeeded.
  async function convert(session, visitorId, experimentId) {
    const saved = lookup(session, visitorId, experimentId);
    return saved?.exposed ? hub.convert(saved.assignment) : null;
  }
  return Object.freeze({ handle, convert });
}

module.exports = { createExperimentHub, createSessionBridge, ExperimentHubError };
