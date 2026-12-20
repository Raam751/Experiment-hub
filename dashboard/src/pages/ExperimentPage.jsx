import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { getExperiment, getVariants, getMetrics, updateExperimentStatus, createVariant, updateVariant, deleteVariant, triggerOptimize } from '../api';
import TrafficBar from '../components/TrafficBar';
import ExperimentResults from '../components/ExperimentResults';
import ExperimentIntegration from '../components/ExperimentIntegration';
import IntegrationSandbox from '../components/IntegrationSandbox';
import DemoStorefront from '../components/DemoStorefront';
import OptimizationResult from '../components/OptimizationResult';
import { useIsAdmin, useUser } from '../contexts/userHooks';

export default function ExperimentPage() {
  const { id: experimentId } = useParams();
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const guest = Boolean(useUser()?.expires_at);
  const [params,setParams] = useSearchParams();
  const tab = ['setup','connect','demo','results','examples'].includes(params.get('tab')) ? params.get('tab') : 'setup';
  const source = guest ? 'demo' : ['live','demo','legacy'].includes(params.get('source')) ? params.get('source') : 'live';
  const go = (next, dataset = source) => setParams({ tab: next, source: dataset });
  const [connectionMetrics,setConnectionMetrics] = useState([]);
  const [loadedSource,setLoadedSource] = useState(null);
  const latestRequest = useRef(0);
  const [experiment, setExperiment] = useState(null);
  const [variants, setVariants] = useState([]);
  const [metrics, setMetrics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [optimizing, setOptimizing] = useState(false);
  const [optimizeResult, setOptimizeResult] = useState(null);
  const [beforeWeights, setBeforeWeights] = useState([]);
  const [showAddVariant, setShowAddVariant] = useState(false);
  const [variantForm, setVariantForm] = useState({ name: '', weight: '', is_control: false, description: '', implementation_key: '' });
  const [actionLoading, setActionLoading] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [savingVariant, setSavingVariant] = useState(false);

  const fetchData = useCallback(async () => {
    const requestId = ++latestRequest.current;
    try {
      const [exp, vars, selected, live] = await Promise.all([
        getExperiment(experimentId), getVariants(experimentId),
        getMetrics(experimentId, true, source), source === 'live' || guest ? null : getMetrics(experimentId, true, 'live')
      ]);
      if (requestId !== latestRequest.current) return;
      setLoadedSource(source);
      setError('');
      setExperiment(exp);
      setVariants(vars);
      setMetrics(selected.data || []);
      // Connect always reflects live traffic, except in a simulated guest workspace.
      setConnectionMetrics((live || selected).data || []);
    } catch (err) {
      if (requestId === latestRequest.current) setError(err.message);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [experimentId, source, guest]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleStatusChange = async (newStatus) => {
    if (newStatus === 'ended' && !window.confirm('End this experiment? Live collection will stop and it cannot be restarted.')) return;
    setActionLoading(newStatus);
    setError('');
    try {
      await updateExperimentStatus(experimentId, newStatus);
      await fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleAddVariant = async (e) => {
    e.preventDefault();
    setError('');
    try {
      setSavingVariant(true);
      const updates = { ...variantForm, name: variantForm.name.trim(), weight: Number(variantForm.weight) };
      if (editingId) await updateVariant(editingId, updates);
      else await createVariant(experimentId, updates.name, updates.weight, updates.is_control, {description: updates.description, implementation_key: updates.implementation_key});
      setEditingId(null);
      setShowAddVariant(false);
      setVariantForm({ name: '', weight: '', is_control: false, description: '', implementation_key: '' });
      await fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingVariant(false);
    }
  };

  const handleOptimize = async () => {
    setBeforeWeights([...variants]);
    setOptimizing(true);
    setOptimizeResult(null);
    setError('');
    try {
      const result = await triggerOptimize(experimentId);
      setOptimizeResult(result.data);
      await fetchData();
    } catch (err) {
      setError(err.message);
    } finally {
      setOptimizing(false);
    }
  };

  if (loading) return <div className="container"><div className="empty-state"><span className="spinner" /></div></div>;
  if (!experiment) return <div className="container"><div className="error-msg">{error || 'Not found'}</div></div>;

  const statusActions = {
    draft: [{ label: 'Start Experiment', status: 'running', cls: 'btn-success' }],
    running: [
      { label: 'Pause', status: 'paused', cls: 'btn-secondary' },
      { label: 'End', status: 'ended', cls: 'btn-danger' }
    ],
    paused: [
      { label: 'Resume', status: 'running', cls: 'btn-success' },
      { label: 'End', status: 'ended', cls: 'btn-danger' }
    ],
    ended: []
  };

  const isRunning = experiment.status === 'running';
  const hasData = connectionMetrics.some(m => Number(m.exposures) > 0);
  const totalWeight = variants.reduce((sum, v) => sum + Number(v.weight), 0);
  const readyToStart = variants.length >= 2 && totalWeight === 100 && variants.filter(v => v.is_control).length === 1;

  return (
    <div className="container">
      <button className="btn btn-secondary btn-sm" onClick={() => navigate('/workspace')} style={{ marginBottom: 20 }}>
        ← Back to Experiments
      </button>

      {/* ---- Header Card ---- */}
      <div className={tab === 'connect' ? 'experiment-heading connect-heading' : 'experiment-heading'}>
        <div className="card-header">
          <div>
            <h1 className="page-title">{experiment.name}</h1>
            {tab !== 'connect' && <><p style={{ color: 'var(--text-secondary)', marginTop: 4 }}>{experiment.hypothesis || experiment.description}</p>
            <p className="text-muted">Goal: {experiment.goal} · {experiment.mode === 'adaptive' ? 'Adaptive allocation' : 'Fixed A/B test'}</p></>}
          </div>
          <span className={`badge badge-${experiment.status}`}>{experiment.status}</span>
        </div>
        {isAdmin && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {(statusActions[experiment.status] || []).map(a => (
              <button key={a.status} className={`btn ${a.cls} btn-sm`}
                onClick={() => handleStatusChange(a.status)} disabled={actionLoading !== null || (experiment.status === 'draft' && !readyToStart)}>
                {actionLoading === a.status ? <span className="spinner" /> : a.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <div className="error-msg">{error} <span onClick={() => setError('')} style={{ cursor: 'pointer', float: 'right', fontWeight: 600 }}>✕</span></div>}

      <nav className="workflow-nav" aria-label="Experiment workflow">
        {[['setup','Define'],['connect','Connect'],['demo','Sandbox'],['results','Review results']].map(([value,label],i) => <button key={value} aria-current={tab === value ? 'step' : undefined} className={tab === value ? 'active' : ''} onClick={() => go(value)}><span>{i+1}</span>{label}</button>)}
      </nav>
      {tab !== 'connect' && <button className="text-button" onClick={() => go('examples')}>Examples · optional UI previews</button>}
      {tab === 'connect' && <ExperimentIntegration experiment={experiment} variants={variants}
        metrics={connectionMetrics} onRefresh={fetchData} onSandbox={() => go('demo')} />}
      <div hidden={tab !== 'demo'}><IntegrationSandbox key={experiment.id} experiment={experiment} variants={variants} isAdmin={isAdmin} onChanged={fetchData} onResults={() => go('results','demo')} /></div>
      {tab === 'examples' && <DemoStorefront experiment={experiment} variants={variants} isAdmin={isAdmin} onChanged={fetchData} onResults={() => go('results','demo')} />}
      {tab === 'results' && <>
        {guest && <section className="card guest-guide">
          <div><h3>Try the experiment</h3><p>Compare the two conversion rates below. Simulate another visitor in Sandbox or use Thompson Sampling to change this demo’s traffic split.</p></div>
          <div className="trial-actions">
            <button className="btn btn-secondary" onClick={() => go('demo')}>Open sandbox</button>
            {experiment.mode === 'adaptive' && isRunning && <button className="btn btn-primary" disabled={optimizing || !hasData} onClick={handleOptimize}>{optimizing ? 'Running optimizer…' : 'Optimize demo traffic'}</button>}
          </div>
          {optimizeResult && <OptimizationResult beforeWeights={beforeWeights} afterWeights={optimizeResult.updated_weights || []} variants={variants} />}
        </section>}
        {loadedSource !== source ? <div className="empty-state" role="status">Loading {source} results…</div> : <ExperimentResults key={`${experiment.id}-${source}`} experiment={experiment} metrics={metrics} source={source} onSource={value => go('results',value)} onRefresh={fetchData} onConnect={() => go('connect')} onDemo={() => go('demo')} onChanged={fetchData} isAdmin={isAdmin} />}
        {experiment.mode === 'adaptive' && isAdmin && isRunning && source === 'live' && <details className="advanced-options card"><summary>Advanced: update live traffic allocation</summary><p>Thompson Sampling uses only live visitor outcomes. Updating weights may reassign returning visitors. It is not a winner declaration.</p><button className="btn btn-primary" disabled={optimizing || !hasData} onClick={handleOptimize}>{optimizing ? 'Updating…' : hasData ? 'Recalculate live allocation' : 'Waiting for live outcomes'}</button>{optimizeResult && <OptimizationResult beforeWeights={beforeWeights} afterWeights={optimizeResult.updated_weights || []} variants={variants} />}</details>}
      </>}
      {tab === 'setup' && <>
        <div className="section-heading"><div><div className="eyebrow">DEFINE THE COMPARISON</div><h2>One change. One measurable outcome.</h2><p>{experiment.hypothesis || 'This older experiment has no recorded hypothesis.'}</p></div></div>
        <div className="setup-notice"><strong>{experiment.status === 'draft' ? readyToStart ? 'Ready to connect and try' : 'Complete your allocation' : 'Experiment configuration is locked'}</strong><p>{variants.length} variants · {totalWeight}% allocated · Goal: {experiment.goal}. Starting requires at least two variants, one control, and exactly 100% allocation.</p></div>
        <div className="card"><h3>Conversion definition</h3><p>{experiment.conversion_definition || 'No detailed definition supplied for this older experiment. Confirm the success condition before integrating.'}</p></div>
        {variants.length > 0 && <TrafficBar variants={variants} />}
      {/* ---- Variants Section ---- */}
      <div className="section">
        <div className="section-title">
          Variants ({variants.length})
          {isAdmin && experiment.status === 'draft' && (
            <button className="btn btn-primary btn-sm" onClick={() => { setEditingId(null); setVariantForm({ name: '', weight: '', is_control: false, description: '', implementation_key: '' }); setShowAddVariant(true); }}>
              + Add Variant
            </button>
          )}
        </div>

        {showAddVariant && (
          <form onSubmit={handleAddVariant} style={{ marginBottom: 16 }}>
            <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-group" style={{ flex: 2, marginBottom: 0 }}>
                <label className="form-label" htmlFor="variant-name">Name</label>
                <input id="variant-name" className="form-input" value={variantForm.name} placeholder="e.g. Control (Blue)"
                  onChange={e => setVariantForm({ ...variantForm, name: e.target.value })} required />
              </div>
              <label className="field-label">Experience description<textarea className="form-input" maxLength={2000} value={variantForm.description} onChange={e => setVariantForm({...variantForm,description:e.target.value})} /></label>
              <label className="field-label">Developer mapping key<input className="form-input" maxLength={120} pattern="[a-zA-Z0-9_-]*" value={variantForm.implementation_key} onChange={e => setVariantForm({...variantForm,implementation_key:e.target.value})} /></label>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label className="form-label" htmlFor="variant-weight">Weight (%)</label>
                <input id="variant-weight" className="form-input" type="number" min="0" max="100" value={variantForm.weight}
                  onChange={e => setVariantForm({ ...variantForm, weight: e.target.value })} required />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                <input type="checkbox" checked={variantForm.is_control}
                  onChange={e => setVariantForm({ ...variantForm, is_control: e.target.checked })} /> Control
              </label>
              <button type="submit" className="btn btn-success btn-sm" disabled={savingVariant}>{savingVariant ? 'Saving…' : editingId ? 'Save changes' : 'Add'}</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddVariant(false)}>Cancel</button>
            </div>
          </form>
        )}

        {variants.map(v => (
          <div key={v.id} className="variant-row">
            <div className="variant-name">
              {v.name}
              <p className="text-muted">{v.description}</p><code>{v.implementation_key || `variant_${v.id}`}</code>
              {v.is_control && <span className="variant-control-tag">CONTROL</span>}
            </div>
            <div className="variant-weight">{v.weight}%</div>
            {isAdmin && experiment.status === 'draft' && <div className="variant-actions">
              <button className="btn btn-secondary btn-sm" onClick={() => { setEditingId(v.id); setVariantForm({ name: v.name, weight: v.weight, is_control: v.is_control, description: v.description || '', implementation_key: v.implementation_key || '' }); setShowAddVariant(true); }}>Edit</button>
              <button className="btn btn-danger btn-sm" onClick={async () => {
                if (!window.confirm(`Remove ${v.name}?`)) return;
                try { await deleteVariant(v.id); await fetchData(); } catch (err) { setError(err.message); }
              }}>Remove</button>
            </div>}
          </div>
        ))}

        {variants.length === 0 && (
          <div className="empty-state" style={{ padding: 30 }}>
            <p>No variants yet. Add a control and a treatment, allocating 100% between them.</p>
          </div>
        )}
      </div>
      <div className="wizard-actions"><button className="btn btn-secondary" onClick={() => go('demo')}>Open sandbox</button><button className="btn btn-primary" onClick={() => go('connect')}>Connect your website →</button></div>
      </>}
    </div>
  );
}
