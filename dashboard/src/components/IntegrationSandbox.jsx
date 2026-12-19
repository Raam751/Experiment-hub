import { useState } from 'react';
import PropTypes from 'prop-types';
import { assignDemo, exposeDemo, convertDemo } from '../api';
import SimulatorPanel from './SimulatorPanel';

export default function IntegrationSandbox({experiment,variants,isAdmin,onChanged,onResults}) {
  const [assignment,setAssignment]=useState(null);
  const [exposed,setExposed]=useState(false);
  const [converted,setConverted]=useState(false);
  const [events,setEvents]=useState([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const eligible=['draft','running'].includes(experiment.status) && variants.length>=2 && variants.reduce((sum,v)=>sum+v.weight,0)===100;
  async function act(action) {
    setBusy(true); setError('');
    try {
      if(action==='assign') {
        const result=await assignDemo(experiment.id,`sandbox_${crypto.randomUUID()}`);
        setAssignment(result);setExposed(false);setConverted(false);
        setEvents([{action:'assignment',payload:{user_id:result.userId,variant_id:result.variant.id},note:'No event recorded. Your product would render the mapped experience next.'}]);
      } else {
        if(action==='exposure') { await exposeDemo(experiment.id,assignment.userId,assignment.variant.id);setExposed(true); }
        else { await convertDemo(experiment.id,assignment.userId);setConverted(true); }
        setEvents(rows=>[...rows,{action,payload:{experiment_id:experiment.id,user_id:assignment.userId,variant_id:assignment.variant.id,type:action,source:'demo'},note:action==='exposure'?'Simulated display acknowledged.':'Simulated goal completion recorded.'}]);
        await onChanged();
      }
    } catch(err) {setError(err.message);} finally {setBusy(false);}
  }
  return <div className="workflow-panel">
    <div className="section-heading"><div><div className="eyebrow">INTEGRATION SANDBOX</div><h2>Trace any experience from assignment to outcome.</h2><p>Exercise the API contract without building a sample website or collecting live traffic.</p></div><button className="btn btn-secondary" onClick={onResults}>View sandbox results →</button></div>
    <div className="demo-banner">Manual simulation · writes only to Demo traffic · no real UI, payment, account, or campaign is executed.</div>
    <section className="card"><h3>Conversion contract</h3><strong>{experiment.goal}</strong><p>{experiment.conversion_definition || 'This older experiment has no detailed conversion definition. Confirm the exact success condition with your developer before integrating.'}</p></section>
    {!eligible && <p className="setup-notice">Use a draft or running experiment with at least two variants totaling 100%.</p>}
    {!isAdmin && <p className="setup-notice">Only an administrator can send sandbox events.</p>}
    {error && <p role="alert" className="error-msg">{error}</p>}
    <div className="card"><h3>1. Assign a visitor</h3><p>A new ID receives a variant using the configured allocation. Assignment does not count as exposure.</p><button className="btn btn-primary" disabled={busy||!eligible||!isAdmin} onClick={()=>act('assign')}>{assignment?'Assign a new visitor':'Assign visitor'}</button></div>
    {assignment && <><div className="card"><h3>2. Simulate showing the experience</h3><strong>{assignment.variant.name}</strong><p>{assignment.variant.description || 'No experience description supplied.'}</p><p>Variant ID: <code>{assignment.variant.id}</code> → mapping key: <code>{assignment.variant.implementation_key || `variant_${assignment.variant.id}`}</code></p><p>Visitor: <code>{assignment.userId}</code></p><p>In your product, record exposure only after the assigned experience is shown. This button simulates that acknowledgement.</p><button className="btn btn-secondary" disabled={busy||exposed||!eligible||!isAdmin} onClick={()=>act('exposure')}>{exposed?'Exposure recorded':'Simulate exposure'}</button></div>
    <div className="card"><h3>3. Simulate the defined outcome</h3><p>{experiment.conversion_definition || experiment.goal}</p><p>You can leave this visitor without a conversion to represent someone who did not complete the goal.</p><button className="btn btn-secondary" disabled={busy||!exposed||converted||!eligible||!isAdmin} onClick={()=>act('conversion')}>{converted?'Conversion recorded':'Simulate conversion'}</button></div></>}
    <section className="card" aria-live="polite"><h3>Request and event trace</h3>{!events.length && <p>Assign a visitor to begin.</p>}{events.map((event,i)=><div className="code-example" key={i}><strong>{i+1}. {event.action}</strong><p>{event.note}</p><pre><code>{JSON.stringify(event.payload,null,2)}</code></pre></div>)}</section>
    {eligible && isAdmin && <SimulatorPanel experimentId={String(experiment.id)} variants={variants} onSimulated={onChanged} />}
  </div>;
}
IntegrationSandbox.propTypes={experiment:PropTypes.object.isRequired,variants:PropTypes.array.isRequired,isAdmin:PropTypes.bool.isRequired,onChanged:PropTypes.func.isRequired,onResults:PropTypes.func.isRequired};
