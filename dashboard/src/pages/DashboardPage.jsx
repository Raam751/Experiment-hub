import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getExperiments, getExperimentStats, deleteExperiment } from '../api';
import { useIsAdmin } from '../contexts/userHooks';

export default function DashboardPage() {
  const navigate = useNavigate();
  const isAdmin = useIsAdmin();
  const [experiments, setExperiments] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const filtered = experiments.filter(exp =>
    (statusFilter === 'all' || exp.status === statusFilter) &&
    `${exp.name} ${exp.description || ''}`.toLowerCase().includes(query.toLowerCase()));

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
    <div className="container">
      <div className="page-header">
        <div>
          <div className="eyebrow">EXPERIMENT WORKSPACE</div>
          <h1 className="page-title">Build on evidence.</h1>
          <p style={{ color: 'var(--text-muted)', marginTop: 4 }}>
            Design, measure, and refine your next product decision.
          </p>
        </div>
        {isAdmin && (
          <button id="create-experiment-btn" className="btn btn-primary" onClick={() => navigate('/experiments/new')}>
            + New Experiment
          </button>
        )}
      </div>

      <div className="journey-intro"><strong>From a question to a product decision.</strong><p>Define two experiences, connect your website, try the isolated demo, then review real visitor outcomes.</p></div>
      {/* Platform Stats */}
      {stats && (
        <div className="workspace-stats">
          {[
            { label: 'Total', value: stats.total_experiments, color: 'var(--accent)' },
            { label: 'Running', value: stats.running, color: 'var(--green)' },
            { label: 'Live events', value: (stats.total_events || 0).toLocaleString(), color: 'var(--accent)' },
            { label: 'Live visitors', value: (stats.unique_users || 0).toLocaleString(), color: 'var(--accent)' },
          ].map(s => (
            <div key={s.label} className="card" style={{ padding: '14px 18px', cursor: 'default', textAlign: 'center' }}>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, color: s.color }}>{s.value}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.5px', fontWeight: 600 }}>{s.label}</div>
            </div>
          ))}
        </div>
      )}

      {error && <div className="error-msg" role="alert">{error} <button className="text-button" onClick={fetchExperiments}>Retry</button></div>}

      <div className="experiment-toolbar">
        <label className="search-field">
          <span>Find an experiment</span>
          <input className="form-input" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name or description…" />
        </label>
        <label>
          <span>Status</span>
          <select className="form-input" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            {['all', 'draft', 'running', 'paused', 'ended'].map(status => <option key={status} value={status}>{status === 'all' ? 'All statuses' : status}</option>)}
          </select>
        </label>
        <button className="btn btn-secondary" disabled={loading} onClick={fetchExperiments}>Refresh</button>
      </div>

      {loading ? (
        <div className="empty-state"><span className="spinner" /></div>
      ) : error && experiments.length === 0 ? null : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">🧪</div>
          <p>{experiments.length ? 'No experiments match these filters.' : isAdmin ? 'Create your first experiment to get started.' : 'No experiments yet. Ask an administrator to create one.'}</p>
        </div>
      ) : (
        <div className="grid grid-2">
          {filtered.map(exp => (
            <div key={exp.id} className="card experiment-card">
              <div className="card-header">
                <button className="experiment-title" onClick={() => navigate(`/experiments/${exp.id}`)}>{exp.name} <span aria-hidden="true">↗</span></button>
                <span className={`badge badge-${exp.status}`}>{exp.status}</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: 16 }}>
                {exp.hypothesis || exp.description || 'Define what you want to learn.'}
              </p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  Created {new Date(exp.created_at).toLocaleDateString()}
                </span>
                {isAdmin && exp.status === 'draft' && (
                  <button className="btn btn-danger btn-sm" onClick={(e) => { e.stopPropagation(); setConfirmDelete(exp.id); }}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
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
    </div>
  );
}
