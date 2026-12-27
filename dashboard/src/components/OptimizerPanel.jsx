import PropTypes from 'prop-types';
import { useState } from 'react';
import { updateOptimizerSchedule } from '../api';
import { intervals, optimizerProgress } from '../utils/optimizer.mjs';
import './optimizer.css';

function Schedule({ minutes, change, disabled = false }) {
  return <label className="field-label">Automatic checks
    <select className="form-input" disabled={disabled} value={minutes} onChange={e => change(Number(e.target.value))}>
      {intervals.map(([value,label]) => <option value={value} key={value}>{label}</option>)}
    </select>
  </label>;
}
Schedule.propTypes = { minutes: PropTypes.number.isRequired, change: PropTypes.func.isRequired, disabled: PropTypes.bool };

export function OptimizerFields({ settings, change, guest }) {
  return <div className="optimizer-settings">
    <label className="field-label">Exposures per variant
      <input className="form-input" type="number" step="1" min="20" max="1000000" required
        value={settings.min_exposures} onChange={e => change('min_exposures', e.target.value)} />
      <small>Wait for this many unique visitors on each version.</small>
    </label>
    <label className="field-label">Minimum traffic (%)
      <input className="form-input" type="number" step="1" min="1" max="49" required
        value={settings.min_weight} onChange={e => change('min_weight', e.target.value)} />
      <small>Reserve this share for each version.</small>
    </label>
    {!guest && <Schedule minutes={settings.optimizer_interval_minutes} change={v => change('optimizer_interval_minutes',v)} />}
  </div>;
}
OptimizerFields.propTypes = { settings: PropTypes.object.isRequired, change: PropTypes.func.isRequired, guest: PropTypes.bool.isRequired };

const dateLabel = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function OptimizerPanel({ experiment, metrics, variants, guest, isAdmin, refresh, busy, optimize, children }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { rows, ready, fresh } = optimizerProgress(experiment, variants, metrics);
  const schedule = intervals.find(([value]) => value === experiment.optimizer_interval_minutes)?.[1];
  async function reschedule(minutes) {
    setError('');
    setSaving(true);
    try {
      await updateOptimizerSchedule(experiment.id, minutes);
      await refresh();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  const label = !ready ? 'Gathering exposures' : !fresh ? 'Waiting for new outcomes' : 'Ready to optimize';
  return <section className="card optimizer-panel">
    <div className="optimizer-head">
      <div><div className="eyebrow">{guest ? 'DEMO' : 'LIVE'} · ADAPTIVE TRAFFIC</div>
        <h3>{label}</h3>
        <p className="text-muted">Each variant keeps at least {experiment.min_weight}% of new traffic. Returning visitors keep their version.</p>
      </div>
      {!guest && isAdmin && <Schedule minutes={experiment.optimizer_interval_minutes} change={reschedule} disabled={saving || busy} />}
      {!guest && !isAdmin && <span>{schedule}</span>}
    </div>
    <div className="optimizer-progress">
      {rows.map(v => <div key={v.id}>
        <strong>{v.name} · {v.weight}%</strong>
        <progress aria-label={v.name + ' exposures'} value={Math.min(v.exposures, experiment.min_exposures)} max={experiment.min_exposures}/>
        <small>{v.exposures.toLocaleString()} / {experiment.min_exposures.toLocaleString()} required exposures</small>
      </div>)}
    </div>
    <div className="optimizer-head">
      <div className="optimizer-times">
        {experiment.last_optimized_at && <small>Last update · {dateLabel(experiment.last_optimized_at)}</small>}
        {experiment.next_optimization_at && <small>Next check · {dateLabel(experiment.next_optimization_at)}</small>}
        {guest && <small>Demo data only · Manual updates</small>}
        {experiment.optimizer_state === 'failed' && <small role="alert">Last update failed. Refresh results and try again.</small>}
        {error && <span role="alert" className="error-msg">{error}</span>}
      </div>
      {isAdmin && <button className="btn btn-primary" disabled={!ready || !fresh || busy || saving} onClick={optimize}>
        {busy ? 'Updating…' : guest ? 'Optimize demo traffic' : 'Recalculate live allocation'}
      </button>}
    </div>
    {children}
  </section>;
}
OptimizerPanel.propTypes = {
  experiment: PropTypes.object.isRequired, metrics: PropTypes.array.isRequired, variants: PropTypes.array.isRequired,
  guest: PropTypes.bool.isRequired, isAdmin: PropTypes.bool.isRequired, refresh: PropTypes.func.isRequired,
  optimize: PropTypes.func.isRequired, busy: PropTypes.bool.isRequired, children: PropTypes.node
};
