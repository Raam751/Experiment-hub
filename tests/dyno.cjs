// Run from the repo root. Only the app container is subject to the 512 MiB budget.
// The database is disposable. The load generator runs on the Docker host.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { createExperimentHub } = require('../sdk/javascript/index.cjs');

const image = process.argv[2] || 'experimenthub:dyno';
const combined = process.argv.includes('--dashboard');
const monitor = process.argv.includes('--monitor');
const soak = process.argv.includes('--soak');
const tls = process.argv.includes('--tls');
const network = 'eh-' + randomUUID().slice(0, 10);
const sink = network + '-sink';
const fixture = __dirname + '/local-telemetry.cjs:/tmp/local-telemetry.cjs:ro';
const db = network + '-db', app = network + '-app';
const password = randomUUID();
const email = 'owner@example.test';
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

function memory() {
    const output = docker('exec', app, 'sh', '-c',
        'cd /sys/fs/cgroup && cat memory.max memory.swap.max memory.current memory.peak memory.events');
    const [limit, swap, now, peak] = output.split('\n').map(Number);
    assert.equal(limit, 512 * 1024 ** 2);
    assert.equal(swap, 0);
    assert.match(output, /^max 0$/m);
    assert.match(output, /^oom 0$/m);
    assert.match(output, /^oom_kill 0$/m);
    console.log('MiB current', (now / 2 ** 20).toFixed(1), 'peak', (peak / 2 ** 20).toFixed(1),
        'limit hits', output.match(/^max (\d+)/m)[1], 'OOM kills 0');
}

function client(base) {
    let cookie;
    return async (path, method='GET', body, expected=200) => {
        const response = await fetch(base + path, {
            method, headers: { 'Content-Type': 'application/json', 'X-ExperimentHub-Request': '1',
                ...(cookie && { Cookie: cookie }) },
            body: JSON.stringify(body), signal: AbortSignal.timeout(15000)
        });
        const data = await response.json();
        assert.equal(response.status, expected, method + ' ' + path + ' returned ' + response.status);
        if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        return data;
    };
}

async function exercise(base) {
    const owner = client(base);
    await owner('/auth/login', 'POST', { email, password });
    const { id } = await owner('/experiments', 'POST',
        { name:'Synthetic traffic', hypothesis:'Shorter form', goal:'Payment' }, 201);
    await owner('/experiments/' + id + '/status', 'PATCH', { status:'running' });
    const { key } = await owner('/workspace/key', 'POST');
    const sdk = createExperimentHub({ baseUrl:base, apiKey:key, timeoutMs:10000, retries:0 });
    const guests = await Promise.all(Array.from({ length:4 }, async () => {
        const guest = client(base);
        const { experimentId } = await guest('/auth/demo', 'POST', {}, 201);
        const path = '/experiments/' + experimentId;
        return async round => {
            await guest(path + '/demo/visit', 'POST', { user_id:'synthetic-' + round });
            const { data } = await guest(path + '/optimize', 'POST', {});
            assert.equal(data.updated_weights.reduce((sum, w) => sum + w.new_weight, 0), 100);
        };
    }));
    for (let round = 0; round < 6; round++) {
        const clients = Array.from({ length:12 }, async (_, worker) => {
            for (let n = 0; n < 10; n++) {
                const match = await sdk.assign(id, [round, worker, n].join('-'));
                await sdk.expose(match);
                if (n % 2 === 0) await sdk.convert(match);
            }
        });
        await Promise.all([...clients, ...guests.map(run => run(round))]);
    }
    const stats = await owner('/experiments/stats');
    assert.equal(stats.unique_users, 720);
    assert.equal(stats.total_events, 1080);
    console.log('Passed 720 SDK assignments, 720 exposures, 360 conversions and 24 optimizations');
    return { owner, sdk };
}

async function sustainedTraffic({ owner, sdk }) {
    const { id } = await owner('/experiments', 'POST', {
        name:'Adaptive test', hypothesis:'More completed lessons', mode:'adaptive',
        min_exposures:20, min_weight:10, optimizer_interval_minutes:0
    }, 201);
    const path = '/experiments/' + id;
    await owner(path + '/status', 'PATCH', { status:'running' });
    let first;
    for (let round = 0; round < 4; round++) {
        const start = Date.now();
        await Promise.all(Array.from({ length:12 }, async (_, worker) => {
            for (let i = 0; i < 50; i++) {
                const match = await sdk.assign(id, ['extra', round, worker, i].join('-'));
                first ??= match;
                await sdk.expose(match);
                if (i % 2 === 0) await sdk.convert(match);
                await sleep(400);
            }
        }));
        const { data } = await owner(path + '/optimize', 'POST', {});
        assert.equal(data.updated_weights.reduce((sum, w) => sum + w.new_weight, 0), 100);
        assert.deepEqual(await sdk.assign(id, first.visitorId), first);
        await sleep(Math.max(0, 30000 - (Date.now() - start)));
        memory();
    }
    const stats = await owner('/experiments/stats');
    assert.equal(stats.unique_users, 3120);
    assert.equal(stats.total_events, 4680);
    console.log('Passed sustained traffic, sticky assignments and 4 live-mode reallocations');
}

async function main() {
    docker('network', 'create', network);
    try {
        // Generate a private test certificate inside the disposable DB. Only its
        // public certificate crosses into the API containers.
        const postgres = tls ? ['postgres:18-bookworm', 'sh', '-ec', `
            openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=${db} \
                -addext subjectAltName=DNS:${db} -keyout /tmp/db.key -out /tmp/db.crt
            chmod 600 /tmp/db.key
            chown postgres:postgres /tmp/db.key
            exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/db.crt -c ssl_key_file=/tmp/db.key
        `] : ['postgres:16-alpine'];
        docker('run', '-d', '--name', db, '--network', network, '--network-alias', 'wrong-host',
            '-e', 'POSTGRES_PASSWORD=' + password, ...postgres);
        for (let n = 0; n < 60; n++) {
            if (docker('exec', db, 'sh', '-c', 'pg_isready -U postgres -h 127.0.0.1 || true').includes('accepting')) break;
            await sleep(250);
        }
        const options = ['--platform', 'linux/amd64', '--network', network,
            '--memory=512m', '--memory-swap=512m',
            '-e', 'DATABASE_URL=postgresql://postgres:' + password + '@' + db + '/postgres',
            '-e', 'BOOTSTRAP_ADMIN_EMAIL=' + email, '-e', 'BOOTSTRAP_ADMIN_PASSWORD=' + password,
            '-e', 'RUNTIME_API_KEY=' + randomUUID(), '-e', 'BANDIT_API_KEY=' + randomUUID(),
            '-e', 'DISABLE_DEMO=false'];
        if (tls) {
            const ca = docker('exec', db, 'cat', '/tmp/db.crt');
            options.push('-e', 'DATABASE_SSL=true', '-e', 'DATABASE_SSL_CA=' + ca);
            console.log(docker('run', '--rm', ...options, '-e', 'LOG_LEVEL=error',
                '-v', __dirname + '/database-tls.cjs:/app/database-tls.cjs:ro', image, 'node', 'database-tls.cjs'));
        }
        if (!combined) {
            options.push('--user', '45678:45678', '-e', 'DYNO=web.1');
            docker('run', '--rm', ...options, image, 'sh', '-c', 'node migrations/run.js && node bootstrap-admin.js');
        }
        if (monitor) {
            docker('run', '-d', '--platform', 'linux/amd64', '--name', sink, '--network', network,
                '--network-alias', 'collector', '-v', fixture, image, 'node', '/tmp/local-telemetry.cjs');
            options.push('-v', fixture, '-e', 'NODE_OPTIONS=--require=/tmp/local-telemetry.cjs',
                '-e', 'SENTRY_DSN=http://abcdef@collector:9010/1',
                '-e', 'SENTRY_OPTIMIZER_DSN=http://abcdef@collector:9010/2',
                '-e', 'DD_API_KEY=fake-key');
        }
        const start = Date.now();
        const port = combined ? '9617' : '8000'; // Exercise the private port collision fallback.
        docker('run', '-d', '--name', app, ...options, '-p', '127.0.0.1::' + port, '-e', 'PORT=' + port,
            image, ...(combined ? [] : ['bash', 'start.sh', '--released']));
        const base = 'http://' + docker('port', app, port + '/tcp') + (combined ? '/api' : '');
        const owner = client(base);
        while (true) {
            if ((await owner('/ready').catch(() => null))?.status === 'ready') break;
            if (Date.now() - start > 60000 || docker('inspect', '-f', '{{.State.Running}}', app) !== 'true')
                throw Error('Readiness failed');
            await sleep(250);
        }
        console.log('Ready in', (Date.now() - start) / 1000, 'seconds');
        if (combined) {
            const homepage = await fetch(new URL('/', base));
            assert.equal(homepage.status, 200);
            assert.match(await homepage.text(), /<div id="root"/);
        }
        memory();
        const workload = await exercise(base);
        memory();
        if (monitor) {
            const guest = client(base);
            const { experimentId } = await guest('/auth/demo', 'POST', {}, 201);
            await guest('/experiments/' + experimentId + '/optimize', 'POST', { note:'sensitive-canary' }, 502);
            assert.equal((await owner('/ready')).status, 'ready');
            await guest('/experiments/' + experimentId + '/optimize', 'POST', {});
            await sleep(1500);
            memory();
        }
        if (soak) await sustainedTraffic(workload);
        docker('stop', '-t', '15', app);
        assert.equal(docker('inspect', '-f', '{{.State.ExitCode}}', app), '0');
        if (monitor) {
            const events = docker('logs', sink).split('\n').map(line => JSON.parse(line));
            const { widgets } = require('../deploy/datadog-dashboard.json');
            for (const { definition } of widgets) {
                for (const { query } of definition.requests[0].queries) {
                    const metric = query.split(':')[1].split('{')[0];
                    assert.ok(events.some(e => Number.isFinite(e[metric])), 'Missing dashboard metric ' + metric);
                }
            }
            const count = metric => events.reduce((sum, e) => sum + (e['experimenthub.' + metric] || 0), 0);
            assert.equal(count('optimizer.runs'), soak ? 30 : 26);
            if (soak) assert.ok(events.filter(e => e['experimenthub.http.requests']).length >= 2);
            assert.equal(count('optimizer.failures'), 1);
            assert.equal(count('http.server_errors'), 2);
            assert.ok(count('container.memory_bytes') > 0);
            for (const service of ['experimenthub-api', 'experimenthub-optimizer'])
                assert.ok(events.some(e => e.error === service), 'Missing Sentry event for ' + service);
            console.log('Local receivers verified both Sentry sources, redaction, Datadog counts and memory');
        }
    } catch (error) {
        for (const item of (monitor ? [app, sink] : [app])) {
            try { console.error(docker('logs', '--tail', '12', item)); } catch {}
        }
        throw error;
    } finally {
        for (const item of (monitor ? [app, sink, db] : [app, db])) {
            try { docker('rm', '-fv', item); } catch {}
        }
        docker('network', 'rm', network);
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
