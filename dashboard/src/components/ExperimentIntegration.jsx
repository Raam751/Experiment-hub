import { useId, useState } from 'react';
import PropTypes from 'prop-types';
import { useUser } from '../contexts/userHooks';
import { API_BASE } from '../api';
import { developerBrief, mappingKey, trackingCounts } from '../utils/connect.mjs';
import SDKSetup from './SDKSetup';
import CopyButton from './CopyButton';
import './connect.css';

function Hint({ label, children }) {
  const id = useId();
  return <span className="connect-hint">
    <button type="button" aria-label={label} aria-describedby={id} onClick={e => e.currentTarget.focus()}
      onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur(); }}>?</button>
    <span role="tooltip" id={id}>{children}</span>
  </span>;
}
Hint.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

function GoalMark() {
  return <svg className="goal-mark" aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.5">
    <circle cx="30" cy="34" r="25"/><circle cx="30" cy="34" r="16"/>
    <circle cx="30" cy="34" r="7" fill="var(--seal)" stroke="none"/>
    <path d="M30 34 51 13m0 0V5l-9 9v8h8l9-9Z" strokeLinejoin="round" strokeLinecap="round"/>
  </svg>;
}

export default function ExperimentIntegration({ experiment, variants, metrics, onRefresh, onSandbox }) {
  const guest = Boolean(useUser()?.expires_at);
  const [refreshing, setRefreshing] = useState(false);
  const { exposures, conversions } = trackingCounts(metrics);
  const base = new URL(API_BASE, window.location.origin).href.replace(/\/$/, '');
  const active = experiment.status === 'running' || (guest && experiment.status === 'draft');
  const empty = active ? 'Waiting for first ' : 'No ';
  const rows = [['Exposure', exposures], ['Conversion', conversions]];

  return <div className="connect-panel">
    <div className="connect-header">
      <h2>Experiment #{experiment.id} <span>· {experiment.mode === 'adaptive' ? 'Adaptive' : 'Fixed A/B'}</span></h2>
      <CopyButton label="Copy developer brief" text={developerBrief(experiment, variants, base, guest)} />
    </div>
    <section className="experience-map" aria-label="Experiences and conversion">
      <div className="experience-stack">
        {variants.map((v, i) => <div className={'experience-row' + (v.is_control ? ' baseline' : '')} key={v.id}>
          <span className="experience-letter">{i < 26 ? String.fromCharCode(65+i) : i+1}</span>
          <div>
            <div className="map-caption">{v.is_control ? 'Control' : 'Treatment'} · #{v.id}
              <Hint label={'About ' + v.name}>{v.is_control ? 'Baseline experience.' : 'Alternative experience.'} {v.description}</Hint>
            </div>
            <h3>{v.name}</h3>
          </div>
          <div className="map-key">
            <div className="map-caption">Mapping key
              <Hint label={'Mapping key for ' + v.name}>Your app uses this key to choose what to show. The numeric ID identifies the variant for tracking.</Hint>
            </div>
            <code>{mappingKey(v)}</code>
          </div>
          <strong aria-label={v.weight + '% of traffic'}>{v.weight}%</strong>
        </div>)}
        {!variants.length && <p>Add variants in Define to map your experiences.</p>}
      </div>
      <div className="map-connector" aria-hidden="true"><span/></div>
      <div className="goal-panel">
        <GoalMark />
        <div>
          <div className="map-caption">Conversion event</div>
          <h3>{experiment.goal}</h3>
          <p>{experiment.conversion_definition || 'Confirm the exact success condition before tracking.'}</p>
        </div>
      </div>
    </section>
    <section className="event-strip" aria-label="Connection status">
      <div className="event-label">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M1 12h5l4-9 4 18 4-9h5"/></svg>
        {guest ? 'Demo events' : 'Live events'}
        <Hint label="About event counts">{guest ? 'Simulated data in this temporary workspace.' : 'Only live events from your app. Counts are unique per visitor and variant.'} Refresh to check again.</Hint>
      </div>
      <div className="event-counts" aria-live="polite">
        {rows.map(([name, n]) => <span key={name} className={n ? 'received' : ''}>
          <i aria-hidden="true">{n ? '✓' : ''}</i>
          {n ? n.toLocaleString() + ' ' + name.toLowerCase() + (n === 1 ? '' : 's') : empty + name.toLowerCase() + (active ? '' : 's')}
        </span>)}
      </div>
      <button type="button" className="text-button" disabled={refreshing} onClick={async () => {
        setRefreshing(true);
        try { await onRefresh(); } finally { setRefreshing(false); }
      }}>{refreshing ? 'Checking…' : '↻ Refresh'}</button>
      <button className="btn btn-primary" onClick={onSandbox}>Test in sandbox →</button>
    </section>
    {!active && <p className="collection-note">{{draft:'Start the experiment to collect live events.',paused:'Collection paused.',ended:'Collection ended.'}[experiment.status]}</p>}
    <SDKSetup experimentId={Number(experiment.id)} keys={variants.map(mappingKey)} compact />
  </div>;
}
ExperimentIntegration.propTypes = {
  experiment: PropTypes.object.isRequired, variants: PropTypes.array.isRequired,
  metrics: PropTypes.array.isRequired, onRefresh: PropTypes.func.isRequired, onSandbox: PropTypes.func.isRequired
};
