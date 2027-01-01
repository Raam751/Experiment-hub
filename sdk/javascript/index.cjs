'use strict';
const { randomUUID } = require('node:crypto');
const { createExperimentHub, ExperimentHubError, checkId, checkVisitor } = require('./runtime.cjs');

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
