// One process, a fixed set of counters and one outbound request per minute.
// Do not tag requests by URL, workspace, experiment or visitor.
const { readFile } = require('node:fs/promises');
const logger = require('./logger');
const sites = new Set(['datadoghq.com', 'us3.datadoghq.com', 'us5.datadoghq.com',
    'datadoghq.eu', 'ap1.datadoghq.com', 'ap2.datadoghq.com', 'uk1.datadoghq.com',
    'ddog-gov.com', 'us2.ddog-gov.com']);

function empty() {
    return { requests: 0, errors: 0, httpMs: 0, runs: 0, failures: 0, skipped: 0, optimizerMs: 0 };
}

function create(env, send = fetch) {
    const key = env.DD_API_KEY?.trim();
    if (!key) return null;
    const site = env.DD_SITE?.trim() || 'datadoghq.com';
    if (!sites.has(site)) {
        logger.warn('Datadog disabled. Check DD_SITE.');
        return null;
    }
    const environment = env.DD_ENV || env.NODE_ENV || 'development';
    const tags = ['service:experimenthub', 'env:' + environment];
    let counts = empty(), last = Date.now(), pending;

    function http(status, elapsed) {
        counts.requests++;
        counts.httpMs += elapsed;
        if (status >= 500) counts.errors++;
    }

    function optimizer(result, elapsed) {
        if (result === 'skipped') { counts.skipped++; return; }
        counts.runs++;
        counts.optimizerMs += elapsed;
        if (result === 'failed') counts.failures++;
    }

    async function publish() {
        const now = Date.now();
        const interval = Math.max(1, Math.round((now - last) / 1000));
        last = now;
        const batch = counts;
        counts = empty();
        const series = [];
        function add(name, value, type = 1) {
            series.push({ metric: 'experimenthub.' + name, type, tags,
                ...(type === 1 && { interval }), points: [{ timestamp: Math.floor(now / 1000), value }] });
        }
        add('http.requests', batch.requests);
        add('http.server_errors', batch.errors);
        if (batch.requests) add('http.mean_ms', batch.httpMs / batch.requests, 3);
        add('optimizer.runs', batch.runs);
        add('optimizer.failures', batch.failures);
        add('optimizer.skipped', batch.skipped);
        if (batch.runs) add('optimizer.mean_ms', batch.optimizerMs / batch.runs, 3);
        add('node.rss_bytes', process.memoryUsage.rss(), 3);
        // cgroup v2 includes Python and the supervisor in the single-container deployment.
        const memory = Number(await readFile('/sys/fs/cgroup/memory.current', 'utf8').catch(() => NaN));
        if (Number.isFinite(memory)) add('container.memory_bytes', memory, 3);

        const response = await send('https://api.' + site + '/api/v2/series', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2500),
            headers: { 'Content-Type': 'application/json', 'DD-API-KEY': key },
            body: JSON.stringify({ series })
        });
        await response.body?.cancel();
        if (!response.ok) throw Error('Datadog submission failed');
    }

    function flush() {
        if (!pending) pending = publish()
            .catch(() => logger.warn('Datadog metrics batch dropped. Check site, key and connectivity.'))
            .finally(() => { pending = null; });
        return pending;
    }

    return { http, optimizer, flush };
}

let metrics, timer;
function start() {
    metrics = create(process.env);
    if (metrics) {
        timer = setInterval(metrics.flush, 60000);
        timer.unref();
    }
}

function middleware(req, res, next) {
    if (metrics) {
        const started = performance.now();
        res.once('finish', () => metrics.http(res.statusCode, performance.now() - started));
    }
    next();
}

async function close() {
    clearInterval(timer);
    await metrics?.flush();
}

module.exports = { start, middleware, close, create, optimizer: (result, ms) => metrics?.optimizer(result, ms) };
