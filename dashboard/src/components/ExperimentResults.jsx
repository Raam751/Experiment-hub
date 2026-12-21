import { useState } from 'react';
import PropTypes from 'prop-types';
import { useUser } from '../contexts/userHooks';
import { ResultsAssistant } from './ExperimentAssistant';
import { saveDecision } from '../api';
import { monthlyImpact, wilsonInterval } from '../utils/results';

export default function ExperimentResults({ experiment, metrics, source, onSource, onRefresh, onConnect, onDemo, onChanged, isAdmin }) {
  const guest = Boolean(useUser()?.expires_at);
  const [monthlyVisitors,setMonthlyVisitors] = useState('');
  const [target,setTarget] = useState('');
  const [decision,setDecision] = useState(experiment.decision || '');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const total = metrics.reduce((s,m) => s+Number(m.exposures),0);
  const conversions = metrics.reduce((s,m) => s+Number(m.conversions),0);
  const control = metrics.find(m => m.is_control);
  const controlRate = control && Number(control.exposures) > 0 ? Number(control.conversions)/Number(control.exposures) : null;
  const sampled = metrics.filter(m => Number(m.exposures)>0);
  const best = [...sampled].sort((a,b) => Number(b.conversions)/Number(b.exposures)-Number(a.conversions)/Number(a.exposures))[0];
  async function record(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await saveDecision(experiment.id, decision); await onChanged(); }
    catch(err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="workflow-panel">
    <div className="section-heading"><div><div className="eyebrow">REVIEW THE EVIDENCE</div><h2>What did visitors do?</h2><p>Goal: {experiment.goal}</p></div><button className="btn btn-secondary" onClick={onRefresh}>Refresh results</button></div>
    {!guest && <div className="source-tabs" role="group" aria-label="Results dataset">{[['live','Live traffic'],['demo','Demo traffic'],['legacy','Historical / unclassified']].map(([value,label]) => <button key={value} aria-pressed={source === value} className={source === value ? 'selected' : ''} onClick={() => onSource(value)}>{label}</button>)}</div>}
    {!guest && source !== 'live' && <div className="demo-banner">{source === 'demo' ? 'Practice dataset — excluded from product decisions and live optimization.' : 'Preserved events collected before source tracking. Their provenance is unknown; they are excluded from live results.'}</div>}
    {!total ? <div className="card empty-state"><h3>{source === 'live' ? 'Waiting for your first live visitor' : 'No events in this dataset yet'}</h3><p>{source === 'live' ? 'Connect your website and start the experiment. Demo visits appear in their own dataset.' : source === 'legacy' ? 'This experiment has no preserved events from before source tracking.' : 'Use the integration sandbox to simulate exposure and conversion.'}</p>{source !== 'legacy' && <button className="btn btn-primary" onClick={source === 'live' ? onConnect : onDemo}>{source === 'live' ? 'View integration steps' : 'Open integration sandbox'}</button>}</div> : <>
      <div className="results-summary"><div><strong>{total.toLocaleString()}</strong><span>Visitor–variant exposures</span></div><div><strong>{conversions.toLocaleString()}</strong><span>Converted visitor–variant pairs</span></div><div><strong>{(conversions/total*100).toFixed(1)}%</strong><span>Observed conversion rate</span></div></div>
      <div className="results-insight"><strong>{source === 'live' ? 'Observed performance, not a declared winner' : 'Explore how the comparison works'}</strong><p>{best?.variant_name} has an observed rate of {best ? (Number(best.conversions)/Number(best.exposures)*100).toFixed(1) : '0'}%. {sampled.length < metrics.length ? 'Some variants have not received visitors yet.' : 'A higher observed rate alone does not establish a reliable improvement.'}</p></div>
      <div className="result-cards">{metrics.map(m => {
        const n=Number(m.exposures), c=Number(m.conversions), rate=n ? c/n : 0;
        const interval=wilsonInterval(c,n);
        const lift=n && controlRate > 0 && !m.is_control ? (rate/controlRate-1)*100 : null;
        return <article className="card result-card" key={m.variant_id}><div className="card-header"><h3>{m.variant_name}</h3>{m.is_control && <span className="badge badge-draft">Control</span>}</div><strong className="result-rate">{n ? `${(rate*100).toFixed(1)}%` : '—'}</strong><p>{c.toLocaleString()} converted / {n.toLocaleString()} exposed</p><div className="rate-track"><span style={{ width: `${rate*100}%` }} /></div><p className="text-muted">{lift !== null ? `${lift >= 0 ? '+' : ''}${lift.toFixed(1)}% relative to control (observed)` : m.is_control ? 'Control baseline' : 'Comparison unavailable until the control has conversions'}</p>{interval && experiment.mode === 'fixed' && <p className="interval-label">95% Wilson interval: {(interval[0]*100).toFixed(1)}–{(interval[1]*100).toFixed(1)}%</p>}</article>;
      })}</div>
      <p className="text-muted">Repeat events count once per visitor, variant, and dataset. Only visitors with an exposure enter the denominator; conversions must match that exposure. {experiment.mode === 'fixed' ? 'Intervals describe uncertainty in each rate; they do not test the difference or provide a stopping rule. Plan sample size and duration before deciding.' : 'Adaptive allocations can expose a returning visitor to multiple variants. These counts are descriptive; no fixed-test significance claim is shown.'}</p>
    </>}
    <ResultsAssistant experiment={experiment} metrics={metrics} source={source} />
    {experiment.mode === 'fixed' && source !== 'legacy' && <section className="card impact-estimate"><h3>What could this mean per month?</h3><p>Goal: {experiment.goal}. Compare a full rollout of each treatment with keeping the control.</p>
      <label className="field-label">Eligible visitors per month<input className="form-input" type="number" min="1" step="1" placeholder="For example, 12000" value={monthlyVisitors} onChange={e => setMonthlyVisitors(e.target.value)} /></label>
      <label className="field-label">Target additional goal completions<input className="form-input" type="number" min="0" step="1" value={target} onChange={e => setTarget(e.target.value)} /></label>
      {Number(monthlyVisitors)>0 && target !== '' && Number(target)>=0 && <p>Your target requires a {(Number(target)/Number(monthlyVisitors)*100).toFixed(2)} percentage-point increase in conversion rate.</p>}
      {metrics.filter(m => !m.is_control).map(m => { const impact=monthlyImpact(Number(monthlyVisitors),control,m); return <p key={m.variant_id}><strong>{m.variant_name}: </strong>{impact === null ? 'Enter monthly traffic and collect exposures for both variants to see a scenario.' : `${impact>=0?'+':''}${Math.round(impact).toLocaleString()} goal completions per month (scenario)`}</p>; })}
      <p className="text-muted">Monthly eligible visitors × (treatment conversion rate − control conversion rate). Assumes the same audience and rates persist after full rollout; this is not the gain during a 50/50 test. {source === 'demo' ? 'Demo data is synthetic: this is an illustration, not a business forecast.' : 'Observed differences may be noise. This point estimate does not establish significance or guarantee future outcomes.'}</p>
    </section>}
    <section className="card decision-card"><h3>{experiment.status === 'ended' ? 'Record your product decision' : 'Decide when the experiment is complete'}</h3><p>{guest ? 'Practice ending the test and recording a decision using synthetic data.' : experiment.status === 'ended' ? 'Explain what you learned, what you will ship, and the remaining uncertainty. Ending a test does not automatically choose or deploy a variant.' : experiment.status === 'draft' ? 'Connect your website and start collecting live traffic when you are ready. Demo outcomes are for practice; they are not product evidence.' : 'Review live data against your planned sample size and duration. You can end the experiment using the control above, then save your conclusion here.'}</p>
      {experiment.decision && <blockquote>{experiment.decision}</blockquote>}
      {experiment.status === 'ended' && isAdmin && <form onSubmit={record}><label className="field-label">Decision and rationale<textarea className="form-input" required maxLength={2000} value={decision} onChange={e => setDecision(e.target.value)} placeholder="Keep the control / ship the treatment / inconclusive — because…" /></label>{error && <p role="alert" className="error-msg">{error}</p>}<button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save decision'}</button></form>}
    </section>
  </div>;
}
ExperimentResults.propTypes = { experiment: PropTypes.object.isRequired, metrics: PropTypes.array.isRequired, source: PropTypes.string.isRequired, onSource: PropTypes.func.isRequired, onRefresh: PropTypes.func.isRequired, onConnect: PropTypes.func.isRequired, onDemo: PropTypes.func.isRequired, onChanged: PropTypes.func.isRequired, isAdmin: PropTypes.bool.isRequired };
