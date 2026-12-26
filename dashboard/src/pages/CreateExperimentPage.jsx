import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { experimentTemplates, templateSetup } from '../utils/templates';
import { DraftAssistant, DesignReview } from '../components/ExperimentAssistant';
import { createExperiment } from '../api';
import { useIsAdmin } from '../contexts/userHooks';

export default function CreateExperimentPage() {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const [params] = useSearchParams();
  const [step, setStep] = useState(0);
  const [setup, setSetup] = useState({ name: '', hypothesis: '', goal: '', conversion_definition: '', control: '', treatment: '', control_description: '', treatment_description: '', control_key: '', treatment_key: '', mode: 'fixed' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (key, value) => setSetup(s => ({ ...s, [key]: value }));
  if (!isAdmin) return <Navigate to="/workspace" replace />;
  async function submit(e) {
    e.preventDefault(); setError('');
    if (step < 2) { setStep(step + 1); return; }
    setBusy(true);
    try {
      const experiment = await createExperiment({ name: setup.name, description: setup.hypothesis, hypothesis: setup.hypothesis, goal: setup.goal, mode: setup.mode, demo_template: 'generic', conversion_definition: setup.conversion_definition,
        variants: [{ name: setup.control, description: setup.control_description, implementation_key: setup.control_key }, { name: setup.treatment, description: setup.treatment_description, implementation_key: setup.treatment_key }] });
      navigate(`/experiments/${experiment.id}?tab=connect`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <main className="container wizard">
    <Link to="/workspace" className="back-link">← All experiments</Link>
    <div className="page-header"><div><div className="eyebrow">NEW EXPERIMENT</div><h1 className="page-title">What do you want to learn?</h1><p>Start with one change and one measurable outcome.</p></div></div>
    <ol className="wizard-steps">{['Define your question', 'Choose experiences', 'Review & create'].map((name,i) => <li key={name} aria-current={step === i ? 'step' : undefined} className={step === i ? 'current' : ''}><span>{i + 1}</span>{name}</li>)}</ol>
    <form className="card wizard-card" onSubmit={submit}>
      {error && <div role="alert" className="error-msg">{error}</div>}
      {step === 0 && <>
        <h2>Define the question</h2><p className="text-muted">What change do you expect to help visitors complete your goal?</p>
        <DraftAssistant defaultOpen={params.get('assistant') === 'open'} onApply={suggestion => setSetup(current => ({ ...current, ...suggestion }))} />
        <details className="advanced-options"><summary>Optional starting templates</summary><p>Illustrative ideas you can edit. These do not implement a UI or promise an uplift.</p><div className="source-tabs">{experimentTemplates.map(row => <button key={row[0]} type="button" onClick={() => setSetup(s => ({...s,...templateSetup(row)}))}>{row[0]}</button>)}</div></details>
        <label className="form-group field-label">Experiment name<input autoFocus className="form-input" value={setup.name} maxLength={255} required pattern=".*\S.*" onChange={e => change('name',e.target.value)} placeholder="Give this experiment a name" /></label>
        <label className="form-group field-label">Hypothesis<textarea className="form-input" value={setup.hypothesis} maxLength={2000} required onChange={e => change('hypothesis',e.target.value)} placeholder="Changing ___ will increase ___ because ___." /></label>
        <label className="form-group field-label">Conversion goal<input className="form-input" value={setup.goal} maxLength={120} required onChange={e => change('goal',e.target.value)} /></label>
        <label className="form-group field-label">When exactly does conversion count?<textarea className="form-input" value={setup.conversion_definition} required maxLength={2000} onChange={e => change('conversion_definition',e.target.value)} placeholder="Record when… Exclude… The source of truth is…" /></label>
        <p className="text-muted">Choose one binary outcome per visitor. Your application detects this condition and sends type: conversion. A label is not an automatic event trigger. Ratings, revenue, quantity, and completion time are not supported metrics.</p>
      </>}
      {step === 1 && <>
        <h2>Compare two experiences</h2><p className="text-muted">Each visitor receives one experience. Both start with 50% of traffic.</p>
        <div className="variant-setup-grid">{[['control','A · CONTROL'],['treatment','B · TREATMENT']].map(([key,label]) => <div className="variant-setup" key={key}><span className="eyebrow">{label} · 50%</span>
          <label className="field-label">Experience name<input className="form-input" value={setup[key]} required maxLength={255} onChange={e => change(key,e.target.value)} /></label>
          <label className="field-label">Experience description<textarea className="form-input" value={setup[`${key}_description`]} required maxLength={2000} onChange={e => change(`${key}_description`,e.target.value)} placeholder="Describe what this group will experience." /></label>
          <label className="field-label">Developer mapping key<input className="form-input" value={setup[`${key}_key`]} required maxLength={120} pattern="[a-zA-Z0-9_-]+" onChange={e => change(`${key}_key`,e.target.value)} placeholder={key === 'control' ? 'experience_current' : 'experience_candidate'} /></label>
          <small>A stable key your developer maps to a component, workflow, asset, or campaign. It does not execute code.</small></div>)}</div>
        <p className="text-muted">Your product implements these experiences. ExperimentHub assigns visitors and measures your defined outcome.</p>
      </>}
      {step === 2 && <>
        <h2>Ready to build the experiment</h2><dl className="review-list"><dt>Question</dt><dd>{setup.hypothesis}</dd><dt>Goal</dt><dd>{setup.goal}</dd><dt>Conversion definition</dt><dd>{setup.conversion_definition}</dd><dt>Experiences</dt><dd>{setup.control} vs. {setup.treatment} · 50/50 allocation</dd></dl>
        <div className="setup-notice"><strong>Fixed A/B test</strong><p>Allocation stays unchanged while the experiment runs. This is the default for a clear comparison.</p></div>
        <details className="advanced-options"><summary>Advanced: adaptive traffic allocation</summary><label className="check-label"><input type="checkbox" checked={setup.mode === 'adaptive'} onChange={e => change('mode',e.target.checked ? 'adaptive' : 'fixed')} />Enable adaptive mode</label><p>Enables manual Thompson Sampling updates using live outcomes. Updates can reassign returning visitors. Results are descriptive, not a fixed-allocation significance test. This choice is locked when you create the experiment.</p></details>
        <DesignReview setup={setup} />
        <p className="text-muted">Creating saves a draft. Use the integration sandbox before starting live traffic.</p>
      </>}
      <div className="wizard-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => step ? setStep(step-1) : navigate('/workspace')}>{step ? 'Back' : 'Cancel'}</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : step === 2 ? 'Create experiment' : 'Continue →'}</button></div>
    </form>
  </main>;
}
