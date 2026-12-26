import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getExperiments, getExperimentStats, deleteExperiment } from '../api';
import { DraftAssistant } from '../components/ExperimentAssistant';
import { useIsAdmin, useUser } from '../contexts/userHooks';

export default function DashboardPage() {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const guest = Boolean(useUser()?.expires_at);
  const [experiments, setExperiments] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const filtered = experiments.filter(exp =>
    (statusFilter === 'all' || exp.status === statusFilter) &&
    `${exp.name} ${exp.description || ''} ${exp.hypothesis || ''} ${exp.goal || ''}`.toLowerCase().includes(query.toLowerCase()));

  const fetchExperiments = async () => {
    setError('');
    setLoading(true);
    try {
      const [data, statsData] = await Promise.all([
        getExperiments(),
        getExperimentStats()
      ]);
      setExperiments(Array.isArray(data) ? data : data.data || []);
      setStats(statsData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchExperiments(); }, []);

  const handleDelete = async (id) => {
    try {
      await deleteExperiment(id);
      setConfirmDelete(null);
      fetchExperiments();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <main className="container workspace">
      <header className="workspace-banner">
        <div className="print-art" aria-hidden="true" />
        <div className="print-label">Workspace</div>
        <h1>Experiments</h1>
        {isAdmin && (
          <button id="create-experiment-btn" className="btn btn-primary" onClick={() => navigate('/experiments/new')}>
            <span aria-hidden="true">＋</span> New experiment
          </button>
        )}
      </header>
      {!isAdmin && <DraftAssistant />}
      {stats && (
        <dl className="workspace-stats">
          {[
            ['Total experiments', stats.total_experiments],
            ['Running', stats.running],
            [guest ? 'Demo events' : 'Live events', stats.total_events],
            [guest ? 'Demo visitors' : 'Live visitors', stats.unique_users],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{Number(value || 0).toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}

      {error && <div className="error-msg" role="alert">{error} <button className="text-button" onClick={fetchExperiments}>Retry</button></div>}

      <div className="experiment-toolbar">
        <label className="search-field">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>
          <input className="form-input" type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="Find an experiment" placeholder="Search experiments…" />
        </label>
        <label>

          <select aria-label="Status" className="form-input" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            {['all', 'draft', 'running', 'paused', 'ended'].map(status => <option key={status} value={status}>{status === 'all' ? 'All statuses' : status}</option>)}
          </select>
        </label>
        <button className="btn btn-secondary" disabled={loading} onClick={fetchExperiments}>Refresh</button>
      </div>

      {loading ? (
        <div className="empty-state"><span className="spinner" /></div>
      ) : error && experiments.length === 0 ? null : filtered.length === 0 ? (
        <div className="empty-state">
          <img src="/crest.svg" alt="" width="48" />
          <p>{experiments.length ? 'No experiments match these filters.' : isAdmin ? 'Create an experiment, then open Connect to get your SDK key and integration code.' : 'No experiments yet. Ask an administrator to create one.'}</p>
        </div>
      ) : (
        <section className="experiment-list" aria-label="Experiment list">
          <div className="list-head" aria-hidden="true">
            <span>Experiment</span><span>Status</span><span>Allocation</span><span>Created</span>
          </div>
          {filtered.map(exp => (
            <article key={exp.id} className="experiment-row">
              <div className="experiment-info">
                <Link to={`/experiments/${exp.id}`}>{exp.name}</Link>
                <p>{exp.hypothesis || exp.description || exp.goal || 'No hypothesis yet'}</p>
              </div>
              <span className={`badge badge-${exp.status}`}>{exp.status}</span>
              <span className="row-mode">{exp.mode === 'adaptive' ? 'Adaptive' : 'Fixed A/B'}</span>
              <time>{new Date(exp.created_at).toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'})}</time>
              {isAdmin && exp.status === 'draft' ?
                <button aria-label={`Delete ${exp.name}`} title="Delete draft" className="delete-draft" onClick={() => setConfirmDelete(exp.id)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
                </button> : <span className="open-row" aria-hidden="true">↗</span>}
            </article>
          ))}
        </section>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <h2 className="modal-title">Delete Experiment?</h2>
            <p style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
              This action cannot be undone. The experiment and all its variants will be permanently removed.
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => handleDelete(confirmDelete)}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
