// Mounted only by tests/dyno.cjs. No test endpoints or fault switches ship in the app.
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { gunzipSync, inflateSync } = require('node:zlib');

if (require.main === module) {
    createServer(async (req, res) => {
        const chunks = [];
        for await (const part of req) chunks.push(part);
        const bytes = Buffer.concat(chunks);
        const decode = { gzip: gunzipSync, deflate: inflateSync }[req.headers['content-encoding']];
        const body = (decode ? decode(bytes) : bytes).toString();
        assert.doesNotMatch(body, /sensitive-canary|owner@example\.test|__Host-eh_session|X-API-Key|synthetic-/i);
        if (req.url === '/api/v2/series') {
            assert.equal(req.headers['dd-api-key'], 'fake-key');
            const { series } = JSON.parse(body);
            console.log(JSON.stringify(Object.fromEntries(series.map(point => [point.metric, point.points[0].value]))));
            res.writeHead(202);
        } else {
            assert.match(req.url, /^\/api\/[12]\/envelope\//);
            const event = JSON.parse(body.trim().split('\n')[2]);
            assert.ok(event.exception.values[0].stacktrace.frames.length);
            assert.ok(!event.request && !event.user && !event.breadcrumbs && !event.extra);
            console.log(JSON.stringify({ error: event.tags.service }));
        }
        res.end('{}');
    }).listen(9010);
} else if (process.argv[1]?.endsWith('server.js')) {
    const send = global.fetch;
    global.fetch = (url, options) => {
        if (url === 'https://api.datadoghq.com/api/v2/series')
            return send('http://collector:9010/api/v2/series', options);
        assert.match(url, /^http:\/\/127\.0\.0\.1:/);
        return send(url, options);
    };
    // The first 24 callbacks execute normally. Fail the 25th inside Express.
    setImmediate(() => {
        const service = require('/app/services/internal.service');
        const update = service.updateVariantWeights;
        let calls = 0;
        service.updateVariantWeights = async (...args) => {
            if (++calls === 25) throw Error('sensitive-canary');
            return update(...args);
        };
    });
}
