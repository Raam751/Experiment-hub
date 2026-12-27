// Local integration test with real PostgreSQL, the SDK, and the Python optimizer.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { createExperimentHub } = require('../sdk/javascript/index.cjs');
const url = new URL(process.env.SESSION_TEST_DATABASE_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname) && url.pathname === '/sessioncheck' && !url.search);
Object.assign(process.env, {
    NODE_ENV:'production', DATABASE_URL:url.href, REDIS_URL:'', DISABLE_REGISTRATION:'false', DISABLE_DEMO:'false',
    BANDIT_SERVICE_URL:'http://127.0.0.1:10339', BANDIT_API_KEY:randomUUID(), RUNTIME_API_KEY:randomUUID()
});
const app = require('../src/app');
const db = require('../src/configs/db');
const guests = require('../src/services/guest.service');
const server = app.listen(0, '127.0.0.1');
let base, optimizer;
function client() {
    let cookie;
    return async (path, method='GET', body, status=200, key) => {
        const response = await fetch(base + path, { method,
            headers:{ 'Content-Type':'application/json','X-ExperimentHub-Request':'1',
                ...(cookie && {Cookie:cookie}), ...(key && {'X-API-Key':key}) },
            body:JSON.stringify(body) });
        assert.equal(response.status, status, method+' '+path+' returned '+response.status);
        if (response.headers.has('set-cookie')) cookie=response.headers.get('set-cookie').split(';')[0];
        if (status !== 204) return response.json();
    };
}
async function run() {
    await once(server, 'listening');
    base='http://127.0.0.1:'+server.address().port;
    optimizer=spawn(process.env.UVICORN || 'uvicorn', ['main:app','--app-dir','bandit-service','--port','10339'],
        {env:{...process.env,NODE_SERVICE_URL:base},stdio:'inherit'});
    for (let i=0; i<50; i++) {
        if (optimizer.exitCode !== null) throw Error('Optimizer did not start');
        if (await fetch(process.env.BANDIT_SERVICE_URL+'/health').then(r=>r.ok).catch(()=>false)) break;
        await sleep(300);
    }
    const a=client(), b=client(), runtime=client(), guest=client(), other=client();
    const setup={name:'Same name',hypothesis:'Faster checkout',goal:'Payment',workspace_id:1,created_by:1};
    async function signup(call) {
        const credentials={email:randomUUID()+'@example.test',password:randomUUID()+'9a'};
        await call('/auth/register','POST',{...credentials,workspace_id:1,role:'viewer'},201);
        await call('/auth/login','POST',credentials);
        const {user}=await call('/auth/me');
        assert.equal(user.role,'admin');
        assert.notEqual(user.workspace_id,1);
        assert.deepEqual(await call('/experiments'),[]);
        const exp=await call('/experiments','POST',setup,201);
        assert.equal(exp.workspace_id,user.workspace_id);
        const path='/experiments/'+exp.id;
        const [variant]=await call(path+'/variants');
        const {key}=await call('/workspace/key','POST');
        assert.ok(key && !(await call('/workspace/key')).key);
        return {user,path,variant,key,id:exp.id};
    }
    const x=await signup(a), y=await signup(b);
    assert.notEqual(x.user.workspace_id,y.user.workspace_id);
    assert.equal((await a('/experiments?status=draft')).length,1);
    assert.deepEqual((await a('/experiments')).map(e=>e.id),[x.id]);
    for (const [method,path] of [['GET',''],['DELETE',''],['PATCH',''],['PATCH','/status'],['PATCH','/decision'],
        ['GET','/metrics?compute=true'],['GET','/variants'],['POST','/variants'],['POST','/optimize'],
        ['POST','/simulate'],['POST','/demo/assign'],['POST','/demo/convert'],['GET','/assignment-preview?user_id=1']]) {
        await b(x.path+path,method,method==='GET'?undefined:{},404);
    }
    for (const method of ['DELETE','PATCH']) await b('/variants/'+x.variant.id,method,{},404);
    await b('/auth/promote','POST',{userId:x.user.id,role:'viewer'},404);
    await a('/auth/demo','POST',{},409);
    for(const [call,item] of [[a,x],[b,y]]) await call(item.path+'/status','PATCH',{status:'running'});
    const sdk=createExperimentHub({baseUrl:base,apiKey:x.key});
    const assignment=await sdk.assign(x.id,'shopper');
    await sdk.expose(assignment); await sdk.convert(assignment); await sdk.convert(assignment);
    for (const key of [y.key,process.env.RUNTIME_API_KEY]) await runtime(x.path+'/assign','POST',{user_id:'x'},404,key);
    const events=[x,y].map(item=>({experiment_id:item.id,variant_id:item.variant.id,user_id:'mixed',type:'exposure'}));
    await runtime('/events','POST',events,400,x.key);
    assert.equal((await a('/experiments/stats')).total_events,2);
    assert.equal((await b('/experiments/stats')).total_events,0);
    const {key}=await a('/workspace/key','POST');
    await runtime(x.path+'/assign','POST',{user_id:'x'},403,x.key);
    await runtime(x.path+'/assign','POST',{user_id:'x'},200,key);
    await a('/workspace/key','DELETE');
    await runtime(x.path+'/assign','POST',{user_id:'x'},403,key);
    const demo=await guest('/auth/demo','POST',{},201);
    await other('/auth/demo','POST',{},201);
    const path='/experiments/'+demo.experimentId;
    await other(path,'GET',undefined,404);
    await guest('/workspace/key','POST',{},403);
    await guest(x.path,'GET',undefined,404);
    await guest('/experiments','POST',setup,201);
    await guest(path+'/simulate','POST',{userCount:1001},400);
    const stats=await guest('/experiments/stats');
    assert.equal(stats.unique_users,400);
    await guest(path+'/demo/visit','POST',{user_id:'interview'});
    await guest(path+'/demo/convert','POST',{user_id:'interview'});
    assert.equal((await guest('/experiments/stats')).total_events,593);
    const optimized=await guest(path+'/optimize','POST',{});
    assert.equal(optimized.data.updated_weights.reduce((sum,w)=>sum+w.new_weight,0),100);
    await require('./adaptive.cjs')({ owner:b, outsider:a, guest, guestPath:path, baseUrl:base });
    const {user}=await guest('/auth/me');
    await db.query("UPDATE workspaces SET expires_at=NOW()-interval '1 second' WHERE id=$1",[user.workspace_id]);
    await guest('/auth/me','GET',undefined,401);
    await guests.cleanup();
    assert.equal((await db.query('SELECT 1 FROM events WHERE experiment_id=$1',[demo.experimentId])).rowCount,0);
    assert.equal((await db.query('SELECT 1 FROM users WHERE id=$1',[user.id])).rowCount,0);
    assert.equal((await other('/experiments')).length,1);
    assert.equal((await a('/experiments/stats')).total_events,2);
    console.log('PASS workspace isolation, SDK, atomic batches, key rotation, guests, optimization and expiry');
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
    optimizer?.kill();
    server.close();
    await db.pool.end();
});
