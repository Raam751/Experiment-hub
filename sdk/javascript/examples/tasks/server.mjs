// Standalone local demo using only Node and the SDK. Sessions expire with this process.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createExperimentHub, createSessionBridge, ExperimentHubError } from '@experimenthub/sdk';

export function createTaskApp({ hub, experimentId }) {
  const bridge = createSessionBridge(hub, { [experimentId]: ['blank_list', 'guided_list'] });
  const sessions = new Map();
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const json = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.method === 'GET' && req.url === '/browser.mjs') {
        res.setHeader('Content-Type', 'text/javascript');
        return res.end(await readFile(new URL('../../browser.mjs', import.meta.url)));
      }
      const sid = req.headers.cookie?.match(/(?:^|; *)eh_tasks=([a-f0-9-]+)/)?.[1];
      let session = sessions.get(sid);
      if (req.method === 'GET' && req.url === '/') {
        if (!session) {
          const id = randomUUID();
          session = { visitorId: randomUUID(), tasks: [] };
          sessions.set(id, session);
          res.setHeader('Set-Cookie', 'eh_tasks=' + id + '; HttpOnly; SameSite=Lax; Path=/');
        }
        const page = await readFile(new URL('./index.html', import.meta.url), 'utf8');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.end(page.replace('__EXPERIMENT_ID__', String(experimentId)));
      }
      if (!session) return json(401, { error: 'Open the homepage first' });
      if (req.method === 'GET' && req.url === '/tasks') return json(200, session.tasks);
      if (req.method !== 'POST' || !['/api/experiments', '/tasks'].includes(req.url)) return json(404, {});
      if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return json(403, {});
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, {});
      let raw = '';
      req.setEncoding('utf8');
      for await (const part of req) {
        raw += part;
        if (raw.length > 4096) return json(413, {});
      }
      const body = JSON.parse(raw);
      if (req.url === '/api/experiments') {
        return json(200, await bridge.handle(session, session.visitorId, body));
      }
      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 120) return json(400, { error: 'Enter a task of up to 120 characters' });
      session.tasks.push(title);
      json(201, session.tasks);
      // The task has already been saved. Analytics failure must never repeat that action.
      if (session.tasks.length === 1) {
        void bridge.convert(session, session.visitorId, experimentId)
          .catch(error => console.warn('Task saved, tracking unavailable:', error.message));
      }
    } catch (error) {
      const status = error instanceof SyntaxError ? 400 :
        error instanceof ExperimentHubError && error.status ? error.status : 503;
      json(status, { error: 'Request unavailable' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const experimentId = Number(process.env.EXPERIMENT_ID);
  if (!Number.isSafeInteger(experimentId) || experimentId < 1) throw new Error('Set EXPERIMENT_ID');
  const hub = createExperimentHub({
    baseUrl: process.env.EXPERIMENT_API_URL || 'http://127.0.0.1:3300',
    apiKey: process.env.EXPERIMENT_RUNTIME_KEY
  });
  const port = Number(process.env.PORT || 3450);
  createTaskApp({ hub, experimentId }).listen(port, '127.0.0.1', () => {
    console.log('Task demo at http://localhost:' + port);
  });
}
