// Called by workspaces.cjs with its disposable PostgreSQL database and Python process.
const assert = require('node:assert/strict');
const { createExperimentHub } = require('../sdk/javascript/index.cjs');
const db = require('../src/configs/db');
const { runDue } = require('../src/services/optimizerScheduler');
const { hashToBucket } = require('../src/services/assignment.service');
const runs = require('../src/repositories/optimizer.repository');
const internal = require('../src/services/internal.service');

module.exports = async function adaptive({ owner, outsider, guest, guestPath, baseUrl }) {
    const { key } = await owner('/workspace/key', 'POST');
    const sdk = createExperimentHub({baseUrl, apiKey:key, timeoutMs:10000});
    const { id } = await owner('/experiments', 'POST', {
        name:'Adaptive lessons', hypothesis:'Interactive lessons improve completion', mode:'adaptive',
        min_exposures:20, min_weight:10, optimizer_interval_minutes:15
    }, 201);
    const path = '/experiments/'+id;
    const status = value => owner(path+'/status','PATCH',{status:value});
    const [a,b] = await owner(path+'/variants');
    const weights = async () => (await owner(path+'/variants')).map(v => v.weight);
    const schedule = {optimizer_interval_minutes:60};
    await outsider(path+'/optimizer-schedule','PATCH',schedule,404);
    await guest(guestPath+'/optimizer-schedule','PATCH',schedule,400);
    await owner(path+'/optimizer-schedule','PATCH',{optimizer_interval_minutes:7},400);
    assert.ok((await status('running')).next_optimization_at);
    const due = () => db.query("UPDATE experiments SET next_optimization_at=NOW()-INTERVAL '1 minute' WHERE id=$1",[id]);
    const ids = [];
    for(let i=0; ids.length<3; i++) {
        const bucket=hashToBucket(id,'learner-'+i);
        if(bucket>=10 && bucket<50) ids.push('learner-'+i);
    }
    // A read-only preview must not reserve an assignment. A sandbox assignment
    // persists separately and must not pin the same visitor on the live site.
    await owner(path+'/assignment-preview?user_id='+ids[1]);
    assert.equal((await owner(path+'/demo/assign','POST',{user_id:ids[2]})).variant.id,a.id);
    const batch = await Promise.all(Array.from({length:6},()=>sdk.assign(id,ids[0])));
    assert.ok(batch.every(x=>x.variantId===a.id));
    const pins = await db.query("SELECT * FROM visitor_assignments WHERE experiment_id=$1 AND source='live'",[id]);
    assert.equal(pins.rowCount,1);
    await assert.rejects(sdk.expose({...batch[0],variantId:b.id}), {status:400});
    const events=[];
    for(let i=0;i<20;i++){
        const assignment={experimentId:id,variantId:b.id,visitorId:'converted'+i};
        events.push({assignment,type:'exposure'},{assignment,type:'conversion'});
        if(i<19) events.push({assignment:{experimentId:id,variantId:a.id,visitorId:'control'+i},type:'exposure'});
    }
    await sdk.trackBatch(events);
    await owner(path+'/optimize','POST',{},400);
    await due();
    await runDue();
    assert.equal((await owner(path)).optimizer_state,'waiting');
    assert.deepEqual(await weights(),[50,50]);
    await sdk.expose(batch[0]);
    const url = process.env.BANDIT_SERVICE_URL;
    try {
        process.env.BANDIT_SERVICE_URL = 'http://127.0.0.1:1';
        await due();
        await runDue();
        assert.equal((await owner(path)).optimizer_state,'failed');
        assert.deepEqual(await weights(),[50,50]);
        assert.equal((await db.query('SELECT 1 FROM optimizer_runs WHERE experiment_id=$1',[id])).rowCount,0);
    } finally { process.env.BANDIT_SERVICE_URL = url; }
    await due();
    await Promise.all([runDue(),runDue()]);
    const applied=await owner(path);
    assert.ok(applied.last_optimized_at);
    assert.equal(Number(applied.last_optimizer_events),60);
    assert.deepEqual(await weights(),[10,90]);
    assert.deepEqual(await sdk.assign(id,ids[0]),batch[0]);
    assert.equal((await sdk.assign(id,ids[1])).variantId,b.id);
    assert.equal((await sdk.assign(id,ids[2])).variantId,b.id);
    // An old API process finishing during deployment may have written just
    // the exposure. The next assignment must still honor that experience.
    await db.query("DELETE FROM visitor_assignments WHERE experiment_id=$1 AND user_id=$2 AND source='live'",[id,ids[0]]);
    assert.deepEqual(await sdk.assign(id,ids[0]),batch[0]);
    assert.equal((await owner(path+'/demo/assign','POST',{user_id:ids[2]})).variant.id,a.id);
    await due();
    await runDue();
    const skipped=await owner(path);
    assert.equal(skipped.optimizer_state,'unchanged');
    assert.equal(skipped.last_optimized_at,applied.last_optimized_at);
    await sdk.convert(batch[0]);
    await owner(path+'/optimize','POST',{});
    assert.equal(Number((await owner(path)).last_optimizer_events),61);

    // A callback racing with a pause and resume cannot apply stale weights.
    await sdk.expose(await sdk.assign(id,'another'));
    const {runId} = await runs.claim(id,'live',false,62,true);
    await assert.rejects(runs.claim(id,'live',false,62,true),{status:409});
    assert.equal((await status('paused')).next_optimization_at,null);
    assert.ok((await status('running')).next_optimization_at);
    await assert.rejects(internal.updateVariantWeights(id,{[a.id]:50,[b.id]:50},runId),/cancelled/);
    await owner(path+'/optimizer-schedule','PATCH',{optimizer_interval_minutes:0});
    assert.equal((await owner(path)).next_optimization_at,null);
    assert.ok((await owner(path+'/optimizer-schedule','PATCH',schedule)).next_optimization_at);
    assert.equal((await status('ended')).next_optimization_at,null);
    console.log('PASS adaptive scheduling, thresholds, floors, pinned assignments, isolation and stale callbacks');
};
