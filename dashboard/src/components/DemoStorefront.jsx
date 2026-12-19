import { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { assignDemo, exposeDemo, convertDemo } from '../api';
import HomepageExperience from './HomepageExperience';
import SimulatorPanel from './SimulatorPanel';

export default function DemoStorefront({ experiment, variants, onChanged, onResults, isAdmin }) {
  const [template,setTemplate] = useState(experiment.demo_template === 'homepage' ? 'homepage' : 'checkout');
  const [previewVariant,setPreviewVariant] = useState('control');
  const [exposed,setExposed] = useState(false);
  const [visitor,setVisitor] = useState(null);
  const [converted,setConverted] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [activity,setActivity] = useState([]);
  const eligible = ['draft','running'].includes(experiment.status) && variants.length >= 2 && variants.reduce((s,v) => s+v.weight,0) === 100;
  async function visit() {
    setBusy(true); setError('');
    try {
      const result = await assignDemo(experiment.id, `store_${crypto.randomUUID()}`);
      setExposed(false); setVisitor(result); setConverted(false);
      setActivity(a => [`Assigned → ${result.variant.name}`, ...a].slice(0,5));
      await onChanged();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!visitor) return;
    let cancelled = false;
    exposeDemo(experiment.id, visitor.userId, visitor.variant.id).then(async () => {
      if (cancelled) return;
      setExposed(true);
      setActivity(a => [`Exposure recorded after the experience rendered → ${visitor.variant.name}`, ...a].slice(0,5));
      await onChanged();
    }).catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [visitor, experiment.id, onChanged]);
  async function purchase() {
    setBusy(true); setError('');
    try {
      await convertDemo(experiment.id, visitor.userId); setConverted(true);
      setActivity(a => [`Conversion recorded → ${experiment.goal}`, ...a].slice(0,5));
      await onChanged();
    } catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="workflow-panel">
    <div className="section-heading"><div><div className="eyebrow">OPTIONAL EXAMPLES</div><h2>Explore sample interfaces.</h2><p>These predefined homepage and checkout illustrations are not your experiment’s implementation. Use Sandbox for a neutral API walkthrough. No real account or payment is created.</p></div><button className="btn btn-secondary" onClick={onResults}>View demo results →</button></div>
    <div className="demo-banner">Demo events only · Never included in live results or live optimization</div>
    {!eligible && <p className="setup-notice">The demo needs a draft or running experiment with at least two variants totaling 100%.</p>}
    {!isAdmin && <p className="setup-notice">You have viewer access. Ask an administrator to run the interactive demo; you can still review its results.</p>}
    {error && <div role="alert" className="error-msg">{error}</div>}
    <label className="field-label demo-template-picker">Demonstration pattern<select className="form-input" value={template} disabled={busy} onChange={e => { setTemplate(e.target.value); setVisitor(null); setConverted(false); setExposed(false); setActivity([]); }}><option value="homepage">Homepage navigation + signup</option><option value="checkout">Checkout button copy</option></select></label>
    <p className="text-muted">These example actions are simulated events only, not evidence that your actual goal occurred. Your experiment’s goal remains “{experiment.goal}”.</p>
    {template === 'homepage' && !visitor && <div className="preview-choice"><strong>Inspect the designs · no events recorded</strong><div className="source-tabs"><button className={previewVariant === 'control' ? 'selected' : ''} onClick={() => setPreviewVariant('control')}>Current menu (control)</button><button className={previewVariant === 'treatment' ? 'selected' : ''} onClick={() => setPreviewVariant('treatment')}>Redesigned menu (treatment)</button></div><p>Choose a design to inspect it. Starting a visitor uses the real allocation; it does not force this preview.</p></div>}
    <div className="store-grid">
      {template === 'homepage' ? <HomepageExperience key={visitor?.userId || previewVariant} treatment={visitor ? !visitor.variant.is_control : previewVariant === 'treatment'} active={!!visitor && exposed && eligible && isAdmin} busy={busy} converted={converted} onComplete={purchase} onCta={() => setActivity(a => ['Signup form opened → no conversion yet', ...a].slice(0,5))} /> : <div className="storefront">
        <div className="store-brand">EVERYDAY GOODS <span>Sample storefront</span></div>
        <div className="store-product-art" aria-label="Illustration of a reusable water bottle"><div className="bottle-cap" /><div className="bottle"><span>EVERY<br/>DAY.</span></div><span className="product-caption">LESS WASTE. MORE ADVENTURE.</span></div>
        <div className="store-product-details"><span className="eyebrow">THE DAILY ESSENTIAL</span><h3>Everyday bottle</h3><p>A reusable bottle for wherever the day takes you.</p><strong className="store-price">$24 <small>Demo product</small></strong>
          {!visitor ? <button className="btn btn-primary store-cta" disabled={busy || !eligible || !isAdmin} onClick={visit}>{busy ? 'Opening…' : 'Enter as a demo visitor'}</button> : <button className="btn btn-primary store-cta" disabled={busy || !exposed || converted || !eligible || !isAdmin} onClick={purchase}>{converted ? 'Demo goal completed ✓' : busy ? 'Recording…' : visitor.variant.is_control ? 'Buy now' : 'Complete purchase'}</button>}
          <p className="text-muted">{visitor ? `This sample button illustrates ${visitor.variant.is_control ? 'the control' : 'a treatment'} experience. Clicking it records “${experiment.goal}” in the demo.` : 'Entering records an exposure and reveals the assigned checkout button.'}</p>
        </div>
      </div>}
      <aside className="card demo-observer"><div className="eyebrow">WHAT JUST HAPPENED</div><h3>A real API flow, with demo data.</h3>
        <ol><li>Assign the visitor to a variant.</li><li>Render the assigned UI, then record exposure.</li><li>Record the goal after successful completion.</li></ol>
        {visitor && <div className="visitor-summary"><strong>{visitor.variant.name}</strong><span>Bucket {visitor.bucket} · {visitor.variant.weight}% allocation</span><code>{visitor.userId}</code></div>}
        <button className="btn btn-secondary" disabled={busy || !eligible || !isAdmin} onClick={visit}>{visitor ? 'Try a new visitor' : 'Enter as a demo visitor'}</button>
        <p className="text-muted">Previewing a design records nothing. A new visitor may receive the same variant. Assignment uses a hash, so it does not alternate.</p>
        <div aria-live="polite" className="activity-feed">{activity.map((line,i) => <p key={`${i}-${line}`}>✓ {line}</p>)}</div>
      </aside>
    </div>
    {eligible && isAdmin && <SimulatorPanel experimentId={String(experiment.id)} variants={variants} onSimulated={onChanged} />}
  </div>;
}
DemoStorefront.propTypes = { experiment: PropTypes.object.isRequired, variants: PropTypes.array.isRequired, onChanged: PropTypes.func.isRequired, onResults: PropTypes.func.isRequired, isAdmin: PropTypes.bool.isRequired };
