// Run against a migrated, disposable sessioncheck database. No provider calls.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const url = new URL(process.env.SESSION_TEST_DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname === '/sessioncheck' && !url.search);
Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: url.href, REDIS_URL: '',
    GEMINI_MOCK: 'false', GEMINI_API_KEY: 'test-key-never-send', GEMINI_WORKSPACE_IDS: '', GEMINI_ADMIN_EMAIL: '', GEMINI_ACCESS: '', GEMINI_SHARED_DAILY_LIMIT: ''
});
const app = require('../src/app');
const db = require('../src/configs/db');
const sessions = require('../src/services/session.service');
const usage = require('../src/repositories/assistant.repository');
const server = app.listen(0, '127.0.0.1');
const http = global.fetch;
const prompts = [];
const draft = {
    name: 'First lesson', hypothesis: 'A short exercise helps learners start.',
    goal: 'Lesson completed', conversion_definition: 'Record only after a passing score.',
    control: 'Read', treatment: 'Practice', control_description: 'Read a tutorial.',
    treatment_description: 'Start with an exercise.', control_key: 'read', treatment_key: 'practice'
};
global.fetch = async (endpoint, options) => {
    assert.equal(endpoint, 'https://generativelanguage.googleapis.com/v1beta/interactions');
    const body = JSON.parse(options.body);
    prompts.push(JSON.parse(body.input));
    const keys = body.response_format.schema.required;
    const output = keys.includes('design') ? { design: 'Could the layout also change?', measurement: 'Who verifies the score?' } :
        keys.includes('explanation') ? { explanation: 'Prior experience could matter.', follow_up: 'Would a hint help?' } : draft;
    return Response.json({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(output) }] }] });
};
const workspaces = [];
async function fixture(role = 'admin', guest = false) {
    const { rows: [workspace] } = await db.query("INSERT INTO workspaces (expires_at) VALUES (CASE WHEN $1 THEN NOW()+interval '20 min' END) RETURNING id", [guest]);
    workspaces.push(workspace.id);
    const { rows: [user] } = await db.query("INSERT INTO users(workspace_id, email,password_hash,role) VALUES ($1,$2,'!',$3) RETURNING id",
        [workspace.id, randomUUID() + '@example.test', role]);
    const cookie = 'eh_local=' + await sessions.start(user.id);
    return { id: workspace.id, cookie };
}
async function request(who, path, body, status, country = "IN") {
    const response = await http('http://127.0.0.1:' + server.address().port + '/assistant/' + path, {
        method: 'POST', headers: { Cookie: who.cookie, 'X-Vercel-IP-Country': country, 'Content-Type': 'application/json', 'X-ExperimentHub-Request': '1' },
        body: JSON.stringify({ consent: true, ...body })
    });
    const result = await response.json();
    assert.equal(response.status, status, path + ' ' + JSON.stringify(result));
    return result;
}
async function run() {
    await once(server, 'listening');
    const a = await fixture(), b = await fixture();
    const { rows: [exp] } = await db.query(`INSERT INTO experiments(workspace_id,name,goal,hypothesis,decision,status)
        VALUES ($1,'Private test','Lesson completed','Short exercise','secret decision','ended') RETURNING id`, [a.id]);
    const rows = [];
    for (const control of [true,false]) {
        const name = control ? 'Read' : 'Practice';
        const { rows: [variant] } = await db.query('INSERT INTO variants(experiment_id,name,weight,is_control) VALUES ($1,$2,50,$3) RETURNING id', [exp.id,name,control]);
        const conversions = control ? 12 : 16;
        await db.query(`INSERT INTO metrics(experiment_id,variant_id,source,exposures,conversions) VALUES
            ($1,$2,'live',50,$3),($1,$2,'demo',999,777)`, [exp.id,variant.id,conversions]);
        rows.push({ name, control, exposures: 50, conversions });
    }
    const path = exp.id + '/insights';
    const live = { source: 'live', snapshot: JSON.stringify(rows) };
    await request({cookie:''},'draft',{},401);
    await request(await fixture('viewer'),'draft',{},403);
    await request(await fixture('admin',true),'draft',{},403);
    await request(a,'draft',{ consent: false },400);
    await request(b,path,live,404);
    await request(b,'history',{},422);
    await request(b,'draft',{idea:'Send to user@example.test'},400);
    assert.equal(prompts.length,0);
    await request(a,path,{ ...live, source: 'demo' },400);
    await request(a,path,{ ...live, snapshot: 'stale' },409);
    await request(a,path,live,200);
    assert.deepEqual(prompts[0].variants, rows);
    assert.deepEqual(prompts[0].observed_rate_percent, [24,32]);
    await request(a,'history',{},429);
    const c = await fixture();
    const idea = 'Compare two lesson interfaces';
    await request(c,'draft',{idea, workspace_id:a.id},400);
    const { suggestion } = await request(c,'draft',{idea},200);
    assert.deepEqual(suggestion,draft);
    assert.deepEqual(prompts[1],{ idea });
    await request(c,'review',{ hypothesis:draft.hypothesis, goal:draft.goal, mode:'fixed',
        conversion_definition:draft.conversion_definition, variants:rows.map(r=>({name:r.name,description:r.name,control:r.control})) },200);
    assert.equal(prompts.length,3);
    const history = await usage.history(a.id);
    assert.equal(history.length,1);
    assert.deepEqual(history[0].variants,rows);
    assert.doesNotMatch(JSON.stringify([prompts,history]),/secret decision|777|workspace_id|@example/);
    const next = await fixture();
    const quota = await Promise.all(Array.from({ length: 14 }, () => usage.reserve(next.id)));
    assert.equal(quota.filter(Boolean).length,10);
    await request(next,'draft',{idea},429);
    assert.equal(prompts.length,3);
    await request(a,'draft',{ mock: true, consent: false, idea },400);
    process.env.GEMINI_MOCK = 'true';
    delete process.env.GEMINI_API_KEY;
    const preview = { mock: true, consent: false };
    const followUp = await request(a,'history',preview,200);
    assert.equal(followUp.mock,true);
    assert.equal(followUp.suggestion.control,'Read');
    assert.equal(followUp.suggestion.goal,'Lesson completed');
    assert.equal((await request(a,'draft',{ ...preview, idea },200)).suggestion.control_key,'lesson_terminal');
    assert.equal((await request(a,path,{ ...preview, ...live },200)).mock,true);
    assert.equal(prompts.length,3);
    Object.assign(process.env, {
        GEMINI_MOCK: 'false', GEMINI_API_KEY: 'test-key-never-send',
        GEMINI_ACCESS: 'shared', GEMINI_ADMIN_EMAIL: 'restricted@example.test',
        GEMINI_WORKSPACE_IDS: '1', GEMINI_SHARED_DAILY_LIMIT: '6'
    });
    const guest = await fixture('admin', true), viewer = await fixture('viewer'), member = await fixture();
    const sharedDraft = { idea, eligible: true };
    await db.query('DELETE FROM shared_assistant_usage');
    await request({ cookie: '' }, 'draft', sharedDraft, 401);
    await request(guest, 'draft', { idea }, 400);
    await request(guest, 'draft', { ...sharedDraft, consent: false }, 400);
    await request(guest, 'draft', sharedDraft, 403, 'DE');
    await request(guest, path, { ...live, eligible: true }, 404);
    await request(guest, 'history', { eligible: true }, 403);
    await request(viewer, 'history', { eligible: true }, 403);
    await request(viewer, 'review', { eligible: true }, 403);
    assert.equal(prompts.length, 3);
    for (const who of [viewer, guest, member]) {
        const status = await http('http://127.0.0.1:' + server.address().port + '/assistant', {
            headers: { Cookie: who.cookie, 'X-ExperimentHub-Request': '1' }
        });
        assert.deepEqual(await status.json(), {
            enabled: true, shared: true, blocked: false, mock: false, workspaceLimit: who === guest ? 3 : 10
        });
        assert.deepEqual((await request(who, 'draft', sharedDraft, 200)).suggestion, draft);
    }
    const demo = await fixture('admin', true);
    const { rows: [sample] } = await db.query(`INSERT INTO experiments(workspace_id,name,goal,hypothesis,created_by)
        SELECT workspace_id,'Demo','Completed','Short exercise',id FROM users WHERE workspace_id=$1 RETURNING id`,[demo.id]);
    for (const v of rows) {
        const {rows: [variant]} = await db.query('INSERT INTO variants(experiment_id,name,weight,is_control) VALUES ($1,$2,50,$3) RETURNING id', [sample.id, v.name, v.control]);
        await db.query(`INSERT INTO metrics(experiment_id,variant_id,source,exposures,conversions)
            VALUES ($1,$2,'demo',50,$3),($1,$2,'live',1000,999)`, [sample.id, variant.id, v.conversions]);
    }
    await request(demo,sample.id + '/insights',{ ...live, eligible:true },400);
    await request(demo,sample.id + '/insights',{ ...live, eligible:true, source:'demo' },200);
    assert.equal(prompts.at(-1).dataset, 'simulated practice data');
    assert.deepEqual(prompts.at(-1).variants, rows);
    assert.equal(await usage.reserveShared(guest.id, 3, 6), null);
    assert.equal(await usage.reserveShared(guest.id, 2, 6), 'workspace');
    assert.equal((await db.query('SELECT requests FROM shared_assistant_usage')).rows[0].requests, 5);
    const fresh = await Promise.all(Array.from({ length: 5 }, () => fixture('admin',true)));
    const concurrent = await Promise.all(fresh.map(w => usage.reserveShared(w.id,3,6)));
    assert.equal(concurrent.filter(value => value === null).length,1);
    assert.equal(concurrent.filter(value => value === 'shared').length,4);
    await db.query('DELETE FROM workspaces WHERE id=$1', [guest.id]);
    await request(await fixture('admin',true), 'draft', sharedDraft, 429);
    assert.equal(prompts.length,7);
    await db.query("UPDATE shared_assistant_usage SET usage_day = usage_day - 1");
    assert.equal(await usage.reserveShared(member.id,10,6),null);
    assert.equal((await db.query('SELECT requests FROM shared_assistant_usage')).rows[0].requests,1);
    await db.query('DELETE FROM shared_assistant_usage');
    console.log('PASS: consent, tenants, guest and viewer access, snapshot sources, shared cap, concurrency, expiry and UTC reset');
}
run().catch(err => { console.error(err); process.exitCode = 1; }).finally(async () => {
    global.fetch = http;
    server.close();
    await db.query('DELETE FROM workspaces WHERE id=ANY($1::int[])', [workspaces]);
    await db.pool.end();
});
