// Run against a migrated, disposable sessioncheck database. No provider calls.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const url = new URL(process.env.SESSION_TEST_DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname === '/sessioncheck' && !url.search);
Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: url.href, REDIS_URL: '',
    GEMINI_MOCK: 'false', GEMINI_API_KEY: 'test-key-never-send', GEMINI_WORKSPACE_IDS: '', GEMINI_ADMIN_EMAIL: ''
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
async function request(who, path, body, status) {
    const response = await http('http://127.0.0.1:' + server.address().port + '/assistant/' + path, {
        method: 'POST', headers: { Cookie: who.cookie, 'Content-Type': 'application/json', 'X-ExperimentHub-Request': '1' },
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
    console.log('PASS: consent, roles, tenants, live snapshots, draft and review, redaction, minute and concurrent daily limits');
}
run().catch(err => { console.error(err); process.exitCode = 1; }).finally(async () => {
    global.fetch = http;
    server.close();
    await db.query('DELETE FROM workspaces WHERE id=ANY($1::int[])', [workspaces]);
    await db.pool.end();
});
