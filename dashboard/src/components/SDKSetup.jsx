import WorkspaceKey from './WorkspaceKey';
import { useState } from 'react';
import PropTypes from 'prop-types';
import { API_BASE } from '../api';
import { sdkExamples, sdkFile } from '../utils/sdk.mjs';

const options = [
  ['server', 'Node.js', 'Use choose before rendering. Save its result on your server. Call shown after display and completed after success, each with that same result.'],
  ['route', 'Session route', 'For browser rendering, mount this route on your server first. Use your existing session middleware and a stable visitor ID.'],
  ['browser', 'Browser', 'Use with the session route. Connect each key to a UI function in your app. Confirm the conversion on the server.']
];

function CopyButton({ text }) {
  const [message, setMessage] = useState('Copy');
  return <button type="button" className="btn btn-secondary btn-sm" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setMessage('Copied'); }
    catch { setMessage('Select text to copy'); }
    setTimeout(() => setMessage('Copy'), 2000);
  }}>{message}</button>;
}
CopyButton.propTypes = { text: PropTypes.string.isRequired };

export default function SDKSetup({ experimentId, keys }) {
  const [tab, setTab] = useState('server');
  const base = new URL(API_BASE, window.location.origin).href.replace(/\/$/, '');
  const examples = sdkExamples(base, experimentId, keys);
  const install = 'npm install https://raw.githubusercontent.com/Raam751/Experiment-hub/main/dashboard/public/' + sdkFile;
  return <section className="card sdk-setup">
    <div className="card-header">
      <div><div className="eyebrow">JAVASCRIPT SDK · v0.1.0</div>
        <h3>Connect your application</h3></div>
      <a href={'/' + sdkFile} download={sdkFile} className="btn btn-primary">Download SDK ↓</a>
    </div>
    <p>Run this command in your app’s project folder to install <code>@raam751/sdk</code> from GitHub. The download includes TypeScript declarations and a working task app.</p>
    <div className="sdk-install"><code>{install}</code><CopyButton text={install} /></div>
    <WorkspaceKey />
    <details>
      <summary>Integration code · experiment #{experimentId}</summary>
      <div className="source-tabs" role="group" aria-label="Integration examples">
        {options.map(([id, name]) => <button key={id} aria-pressed={tab === id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>{name}</button>)}
      </div>
      <p>{options.find(([id]) => id === tab)[2]}</p>
      <div className="sdk-code"><CopyButton key={tab} text={examples[tab]} /><pre><code>{examples[tab]}</code></pre></div>
      <p>Node.js 18+. Set <code>EXPERIMENT_API_URL</code> to the API your server can reach. Keep <code>EXPERIMENT_RUNTIME_KEY</code> on the server. Handle tracking failures independently of the user’s action.</p>
    </details>
  </section>;
}
SDKSetup.propTypes = { experimentId: PropTypes.number.isRequired, keys: PropTypes.arrayOf(PropTypes.string).isRequired };
