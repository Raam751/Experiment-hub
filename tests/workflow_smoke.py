"""Integration checks for a locally running stack. Creates isolated test experiments.
Run: WORKFLOW_API=http://127.0.0.1:3300 python3 tests/workflow_smoke.py
"""
import http.cookiejar, json, os, uuid, urllib.request, urllib.error, urllib.parse
base = os.environ.get('WORKFLOW_API', 'http://127.0.0.1:3300')
assert urllib.parse.urlparse(base).hostname in ('localhost','127.0.0.1'), 'Only run this against a local test stack'
client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

def req(path, method='GET', data=None, expected=200, internal=False):
    headers = {'Content-Type':'application/json'}
    headers['X-ExperimentHub-Request'] = '1'
    if os.environ.get('RUNTIME_API_KEY') and (path.endswith('/assign') or path == '/events'):
        headers['X-API-Key'] = os.environ['RUNTIME_API_KEY']
    if internal: headers['X-API-Key'] = os.environ.get('BANDIT_API_KEY','workflow-local-key')
    request = urllib.request.Request(base+path, data=json.dumps(data).encode() if data is not None else None, headers=headers, method=method)
    try:
        with client.open(request, timeout=30) as response: status=response.status; raw=response.read()
    except urllib.error.HTTPError as error: status=error.code; raw=error.read()
    assert status == expected, (path, status, raw)
    return json.loads(raw) if raw else None

def metrics(eid, source):
    return req(f'/experiments/{eid}/metrics?compute=true&source={source}')['data']

def totals(eid, source):
    rows=metrics(eid,source)
    return sum(int(r['exposures']) for r in rows),sum(int(r['conversions']) for r in rows)

def create(mode='fixed'):
    return req('/experiments','POST',{'name':'Workflow check '+str(uuid.uuid4())[:8], 'hypothesis':'Clearer copy increases purchases', 'goal':'Payment completed','conversion_definition':'Payment provider confirms success','demo_template':'generic','mode':mode,'variants':[{'name':'Existing payment','description':'Three steps','implementation_key':'payment_old'},{'name':'Candidate payment','description':'One step','implementation_key':'payment_new'}]},201)['id']

req('/auth/me',expected=401)
signed_in=req('/auth/login','POST',{
    'email':os.environ.get('BOOTSTRAP_ADMIN_EMAIL','admin@experiment.io'),
    'password':os.environ.get('BOOTSTRAP_ADMIN_PASSWORD','Admin123')
})
assert set(signed_in) == {'user'} and req('/auth/me')['user']['id'] == signed_in['user']['id']
eid=create()
variants=req(f'/experiments/{eid}/variants')
assert len(variants)==2 and sum(v['weight'] for v in variants)==100 and sum(v['is_control'] for v in variants)==1
assert variants[1]['implementation_key']=='payment_new'
assert variants[1]['description']=='One step'
req(f'/variants/{variants[1]["id"]}','PATCH',{'description':'One step, with inline validation','implementation_key':'payment_inline'})
updated=req(f'/experiments/{eid}/variants')
assert updated[1]['description']=='One step, with inline validation' and updated[1]['implementation_key']=='payment_inline'
variants=updated
visitor='smoke-'+str(uuid.uuid4())
assert req(f'/experiments/{eid}')['demo_template']=='generic'
assert req(f'/experiments/{eid}')['conversion_definition']=='Payment provider confirms success'
assignment=req(f'/experiments/{eid}/demo/assign','POST',{'user_id':visitor})
assert totals(eid,'demo')==(0,0) # assignment/preview is not exposure
req(f'/experiments/{eid}/demo/convert','POST',{'user_id':visitor},400)
assigned=assignment['variant']['id']
req(f'/experiments/{eid}/demo/exposure','POST',{'user_id':visitor,'variant_id':-1},400)
req(f'/experiments/{eid}/demo/exposure','POST',{'user_id':visitor,'variant_id':assigned})
req(f'/experiments/{eid}/demo/exposure','POST',{'user_id':visitor,'variant_id':assigned})
assert totals(eid,'demo')==(1,0)
req(f'/experiments/{eid}/demo/convert','POST',{'user_id':visitor})
req(f'/experiments/{eid}/demo/convert','POST',{'user_id':visitor})
assert totals(eid,'demo')==(1,1)
assert totals(eid,'live')==(0,0)
req(f'/experiments/{eid}/simulate','POST',{'userCount':40})
assert totals(eid,'demo')[0]==41 and totals(eid,'live')==(0,0)
req(f'/experiments/{eid}/status','PATCH',{'status':'running'})
assigned_live=req(f'/experiments/{eid}/assign','POST',{'user_id':visitor})['variant']
assert assigned_live['implementation_key']==next(v['implementation_key'] for v in variants if v['id']==assigned_live['id'])
vid=variants[0]['id']
event={'experiment_id':eid,'variant_id':vid,'user_id':'live-'+visitor,'type':'exposure'}
req('/events','POST',{**event,'type':'conversion'},400)
req('/events','POST',{**event,'source':'demo'},400)
req('/events','POST',event,201)
response=req('/events','POST',event,201)
assert response['inserted']==0 and response['duplicates']==1
req('/events','POST',{**event,'type':'conversion'},201)
assert totals(eid,'live')==(1,1)
req(f'/experiments/{eid}/optimize','POST',{},400)
req(f'/internal/experiments/{eid}/weights','PATCH',{'weights':{str(v['id']):50 for v in variants}},400,internal=True)
assert req(f'/experiments/{eid}/variants')==variants
req(f'/experiments/{eid}/status','PATCH',{'status':'paused'})
req('/events','POST',{**event,'user_id':'paused'},400)
req(f'/experiments/{eid}/status','PATCH',{'status':'running'})
req(f'/experiments/{eid}/status','PATCH',{'status':'ended'})
req(f'/experiments/{eid}/decision','PATCH',{'decision':'Inconclusive: this is a workflow check, not sufficient product evidence.'})
assert req(f'/experiments/{eid}')['decision'].startswith('Inconclusive')
req(f'/experiments/{eid}/status','PATCH',{'status':'running'},400)
req(f'/experiments/{eid}/demo/visit','POST',{'user_id':'ended'},400)

adaptive=create('adaptive')
av=req(f'/experiments/{adaptive}/variants')
req(f'/experiments/{adaptive}/status','PATCH',{'status':'running'})
req(f'/experiments/{adaptive}/simulate','POST',{'userCount':20})
req(f'/experiments/{adaptive}/optimize','POST',{},400) # demo data cannot drive live allocation
live=[]
for v in av:
    for i in range(100):
        e={'experiment_id':adaptive,'variant_id':v['id'],'user_id':f'visitor-{i}-{v["id"]}','type':'exposure'}
        live.append(e)
        if i < (3 if v['is_control'] else 12):live.append({**e,'type':'conversion'})
req('/events','POST',live,201)
req(f'/experiments/{adaptive}/optimize','POST',{})
assert sum(v['weight'] for v in req(f'/experiments/{adaptive}/variants'))==100
req('/events','POST',{'experiment_id':adaptive,'variant_id':vid,'user_id':'wrong-variant','type':'exposure'},400)
req(f'/experiments/{adaptive}/status','PATCH',{'status':'ended'})
# A draft that contains demo events can be deleted without FK errors.
draft=create();req(f'/experiments/{draft}/demo/visit','POST',{'user_id':'delete-check'})
req(f'/experiments/{draft}','DELETE',expected=204)
req('/auth/logout','POST',expected=204)
req('/auth/me',expected=401)
req('/experiments',expected=401)
print('PASS: cookie login and logout, atomic setup, generic metadata persistence/editing, isolated assignment/exposure/conversion/simulation, event deduplication, matched exposures, fixed-mode guards, live-only adaptive optimization, pause/end guards, decision persistence, draft cleanup')
