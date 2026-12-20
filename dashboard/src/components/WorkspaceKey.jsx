import PropTypes from 'prop-types';
import { useEffect, useState } from 'react';
import { workspaceKey } from '../api';
import { useUser } from '../contexts/userHooks';

export default function WorkspaceKey({ compact = false }) {
  const user = useUser();
  if (user.expires_at) return compact ? null : <p className="setup-notice">Explore the SDK examples here. Start a permanent workspace to generate a key and collect real events.</p>;
  if (user.role !== 'admin') return <p>Ask your workspace admin for a server key.</p>;
  return <KeyControls compact={compact} key={user.workspace_id} />;
}

WorkspaceKey.propTypes = { compact: PropTypes.bool };

function KeyControls({ compact }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    workspaceKey().then(data => { if (active) setInfo(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);
  const hasKey = info?.suffix || info?.legacy;
  async function change(method) {
    if (hasKey && !window.confirm('The current workspace key will stop working immediately for all connected apps. Continue?')) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try { setInfo(await workspaceKey(method)); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="workspace-key">
    {!compact && <><h3>Workspace API key</h3>
    <p>Set <code>EXPERIMENT_RUNTIME_KEY</code> on your server. This key can assign visitors and record events for all running experiments in this workspace.</p></>}
    {error && <p role="alert" className="error-msg">{error}</p>}
    {info && <div className="trial-actions">
      {hasKey && <strong>{info.legacy ? 'Original server key active' : 'Active · ••••' + info.suffix}</strong>}
      <button disabled={busy} className="btn btn-secondary btn-sm" onClick={() => change('POST')}>{hasKey ? 'Rotate key' : 'Generate key'}</button>
      {hasKey && <button disabled={busy} className="text-button" onClick={() => change('DELETE')}>Revoke key</button>}
    </div>}
    {info?.key && <>
      <p role="status">Copy once. Store as EXPERIMENT_RUNTIME_KEY on your server only.</p>
      <div className="trial-actions">
        <input className="form-input" aria-label="New workspace API key" readOnly value={info.key} onFocus={e => e.target.select()} />
        <button className="btn btn-primary btn-sm" onClick={async () => {
          try { await navigator.clipboard.writeText(info.key); setCopied(true); }
          catch { setError('Select the key and copy it manually.'); }
        }}>{copied ? 'Copied' : 'Copy key'}</button>
        <button className="text-button" onClick={() => setInfo({...info,key:null})}>Hide</button>
      </div>
    </>}
  </div>;
}
KeyControls.propTypes = { compact: PropTypes.bool };
