jest.mock('../configs/logger', () => ({ warn: jest.fn() }));
const logger = require('../configs/logger');
const { sanitize } = require('../configs/sentry');
const { create } = require('../configs/datadog');

test('Sentry keeps code locations and omits request, message, paths, local values and breadcrumbs', () => {
    const result = sanitize({
        user: { email:'secret' }, request: { data:'secret' }, breadcrumbs:['secret'], server_name:'secret',
        extra: { prompt:'secret' }, tags:{ visitor:'secret' }, contexts:{ apiKey:'secret' },
        exception: { values: [{ type:'secret', value:'secret', stacktrace: { frames: [{
            filename:'/secret/config.js', lineno:42, vars:{ token:'secret' }, context_line:'secret'
        }] } }] }
    });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result.exception.values[0].stacktrace.frames[0]).toMatchObject({ filename:'config.js', lineno:42 });
    expect(sanitize({ message:'secret' })).toBeNull();
});

test('Datadog is off without credentials and never sends a key to arbitrary hosts', () => {
    const send = jest.fn();
    expect(create({}, send)).toBeNull();
    expect(create({ DD_API_KEY:'secret', DD_SITE:'datadoghq.com.example.org' }, send)).toBeNull();
    expect(send).not.toHaveBeenCalled();
});

test('Datadog only publishes aggregates and resets counters after each interval', async () => {
    const send = jest.fn().mockResolvedValue({ ok:true });
    const stats = create({ DD_API_KEY:'secret', DD_SITE:'datadoghq.eu', DD_ENV:'demo' }, send);
    stats.http(401, 7);
    stats.http(502, 9);
    stats.optimizer('completed', 10);
    stats.optimizer('skipped');
    stats.optimizer('failed', 20);
    await stats.flush();
    await stats.flush();
    const [url, request] = send.mock.calls[0];
    expect(url).toBe('https://api.datadoghq.eu/api/v2/series');
    expect(request.redirect).toBe('error');
    expect(request.headers['DD-API-KEY']).toBe('secret');
    expect(request.body).not.toContain('secret');
    const series = JSON.parse(request.body).series;
    for (const point of series) {
        expect(point.tags).toEqual(['service:experimenthub', 'env:demo']);
        if (point.type === 1) expect(point.interval).toBeGreaterThan(0);
    }
    expect(Object.fromEntries(series.map(item => [item.metric, item.points[0].value]))).toMatchObject({
        'experimenthub.http.requests':2, 'experimenthub.http.server_errors':1,
        'experimenthub.http.mean_ms':8, 'experimenthub.optimizer.runs':2,
        'experimenthub.optimizer.failures':1, 'experimenthub.optimizer.mean_ms':15,
        'experimenthub.optimizer.skipped':1
    });
    const next = JSON.parse(send.mock.calls[1][1].body).series;
    expect(next.filter(x => x.type === 1).every(x => x.points[0].value === 0)).toBe(true);
});

test('An unavailable collector cannot block requests, stack batches or leak provider errors', async () => {
    const send = jest.fn().mockRejectedValueOnce(Error('secret')).mockResolvedValueOnce({ ok:false });
    const stats = create({ DD_API_KEY:'secret' }, send);
    await Promise.all([stats.flush(), stats.flush()]);
    expect(send).toHaveBeenCalledTimes(1);
    await stats.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('secret');
});
