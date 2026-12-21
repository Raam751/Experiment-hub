import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { askGemini, assistantStatus } from '../api';
import { useUser } from '../contexts/userHooks';
import { outline, resultsContext, reviewChecks } from '../utils/assistant.mjs';
import './assistant.css';

function Preview({ draft, onApply, onDiscard }) {
  return <div className="suggestion">
    <h3>{draft.name}</h3>
    <p>{draft.hypothesis}</p>
    <div className="suggestion-variants">{['control', 'treatment'].map((role, i) =>
      <div key={role}><small>{i ? 'B · Treatment' : 'A · Control'} · 50%</small>
        <strong>{draft[role]}</strong><p>{draft[role + '_description']}</p><code>{draft[role + '_key']}</code>
      </div>)}</div>
    <strong>{draft.goal}</strong><p>{draft.conversion_definition}</p>
    <div className="assistant-actions">
      <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(draft)}>Apply to form</button>
      <button type="button" className="text-button" onClick={onDiscard}>Discard</button>
      <small>Replaces the question and both experiences. You can edit them before saving.</small>
    </div>
  </div>;
}
Preview.propTypes = { draft: PropTypes.object.isRequired, onApply: PropTypes.func.isRequired, onDiscard: PropTypes.func.isRequired };

const titles = { draft: 'Draft from an idea', review: 'Check the design', insights: 'Interpret results' };
const labels = { design: 'Design', measurement: 'Tracking', explanation: 'Possible explanation', follow_up: 'Next test' };
const shares = {
  draft: 'your idea',
  history: 'hypotheses, goals, modes, variant names and live counts from up to three recent ended tests',
  review: 'the hypothesis, goal, conversion rule, mode and experience names and descriptions',
  insights: 'the hypothesis, goal, mode, variant names and live counts'
};

function Panel({ task, endpoint = task, payload, onApply, notes, allowAI }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const [{ enabled, mock }, setProvider] = useState({ enabled: false, mock: false });
  const [idea, setIdea] = useState('');
  const [history, setHistory] = useState(false);
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const draft = task === 'draft';
  const action = history ? 'history' : task;
  const eligible = allowAI && user.role === 'admin' && !user.expires_at;
  useEffect(() => {
    if (!eligible) return;
    let active = true;
    assistantStatus().then(data => { if (active) setProvider(data); })
      .catch(() => { if (active) setProvider({ enabled: false, mock: false }); });
    return () => { active = false; };
  }, [eligible]);

  function clear() {
    setResult(null); setError(''); setConsent(false);
  }
  async function generate() {
    setBusy(true); setError(''); setResult(null);
    try {
      const body = draft ? (history ? {} : { idea: mock ? 'Compare lesson interfaces' : idea }) : payload;
      const { suggestion, mock: simulated } = await askGemini(history ? 'history' : endpoint, body, mock);
      setResult({ output: suggestion, ai: true, simulated });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); setConsent(false); }
  }
  function localDraft() {
    clear();
    try { setResult({ output: outline(idea), ai: false }); }
    catch (err) { setError(err.message); }
  }

  return <details className="assistant" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary><span aria-hidden="true">✦</span>{titles[task]}<small>{enabled ? (mock ? 'Mock Gemini' : 'Gemini available') : draft ? 'Optional' : 'Local checks'}</small></summary>
    {open && <div className="assistant-body">
      {draft && <>
        {enabled && <div className="source-tabs">
          {['Your idea', 'Past experiments'].map((name, i) => <button type="button" key={name} disabled={busy}
            className={Boolean(i) === history ? 'selected' : ''} aria-pressed={Boolean(i) === history}
            onClick={() => { setHistory(Boolean(i)); clear(); }}>{name}</button>)}
        </div>}
        {!history && <>
          <label className="field-label">What would you like to test?
            <textarea className="form-input" maxLength={2000} disabled={busy} value={idea}
              onChange={e => { setIdea(e.target.value); clear(); }}
              placeholder="Compare terminal lessons vs visual lessons for first lesson completion" />
          </label>
          <button type="button" className="btn btn-secondary btn-sm" onClick={localDraft} disabled={busy || !idea.trim()}>Build local outline</button>
          <small>Use “Compare A vs B for goal” for a rule-based outline.{enabled && !mock && ' Gemini also accepts free-form ideas.'}</small>
        </>}
      </>}
      {notes && <><strong>{task === 'review' ? 'Rule-based checks' : 'Calculated from this dataset'}</strong>
        <ul>{notes.length ? notes.map(note => <li key={note}>{note}</li>) :
          <li>No common issues flagged. Confirm tracking and plan the sample size before launching.</li>}</ul></>}
      {eligible && !enabled && <small>Local mode · Gemini is unavailable. No data leaves ExperimentHub.</small>}
      {enabled && eligible && <div className="gemini-actions">
        {mock ? <small>Local simulation · {action === 'draft' ? 'Preview the built-in lesson example, independent of the text above.' : 'Preview an example response.'} No request goes to Google.</small> : <>
        <label><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />
          Share {shares[action]} with Gemini for this request.</label>
        <small>Google may review free-tier inputs and responses. Exclude personal, sensitive or confidential data.</small></>}
        <button className="btn btn-primary btn-sm" type="button" onClick={generate}
          disabled={busy || (!mock && (!consent || (action === 'draft' && idea.trim().length < 8)))}>
          {busy ? 'Preparing…' : mock ? 'Preview mock response' : history ? 'Suggest a follow-up' : 'Ask Gemini'}
        </button>
      </div>}
      {error && <p role="alert" className="error-msg">{error}</p>}
      {result && <div aria-live="polite">
        <div className="eyebrow">{result.simulated ? 'Mock response · simulated locally' : result.ai ? 'Gemini suggestion · review before use' : 'Rule-based outline'}</div>
        {draft ? <Preview draft={result.output} onDiscard={clear} onApply={value => {
          onApply(value); clear(); setOpen(false);
        }} /> : <ul>{Object.entries(result.output).map(([key, value]) => <li key={key}><strong>{labels[key]}</strong> · {value}</li>)}</ul>}
      </div>}
    </div>}
  </details>;
}
Panel.propTypes = { endpoint: PropTypes.string, task: PropTypes.string.isRequired, payload: PropTypes.object, onApply: PropTypes.func, notes: PropTypes.array, allowAI: PropTypes.bool };

export function DraftAssistant({ onApply }) {
  return <Panel task="draft" allowAI onApply={onApply} />;
}
DraftAssistant.propTypes = { onApply: PropTypes.func.isRequired };

export function DesignReview({ setup, variants }) {
  const { hypothesis, goal, conversion_definition, mode } = setup;
  const experiences = variants ? variants.map(v => ({ name: v.name, description: v.description || '', control: v.is_control })) :
    ['control', 'treatment'].map(role => ({ name: setup[role], description: setup[role + '_description'], control: role === 'control' }));
  const payload = { hypothesis, goal, conversion_definition, mode, variants: experiences };
  return <Panel key={JSON.stringify(payload)} task="review" payload={payload} notes={reviewChecks(payload)}
    allowAI={Boolean(hypothesis && conversion_definition && experiences.length >= 2)} />;
}
DesignReview.propTypes = { setup: PropTypes.object.isRequired, variants: PropTypes.array };

export function ResultsAssistant({ experiment, metrics, source }) {
  const { snapshot, notes, canAsk } = resultsContext(metrics, experiment.mode, source);
  const task = experiment.id + '/insights';
  return <Panel key={task + source + snapshot} task="insights" endpoint={task} payload={{ source, snapshot }} notes={notes} allowAI={canAsk} />;
}
ResultsAssistant.propTypes = { experiment: PropTypes.object.isRequired, metrics: PropTypes.array.isRequired, source: PropTypes.string.isRequired };
