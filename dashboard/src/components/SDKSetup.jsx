import { useUser } from '../contexts/userHooks';
import WorkspaceKey from './WorkspaceKey';
import { useState } from 'react';
import PropTypes from 'prop-types';
import { API_BASE } from '../api';
import { Link } from 'react-router-dom';
import CopyButton from './CopyButton';
import { installCommand } from '../utils/connect.mjs';
import { sdkExamples, sdkFile } from '../utils/sdk.mjs';

const options = [
  ['web', 'Web quick start', 'Use these two files for an anonymous browser goal. For payments and other trusted outcomes, use the server integration.'],
  ['server', 'Node.js', 'Use choose before rendering. Save its result on your server. Call shown after display and completed after success, each with that same result.'],
  ['route', 'Session route', 'For browser rendering, mount this route on your server first. Use your existing session middleware and a stable visitor ID.'],
  ['browser', 'Browser', 'Use with the session route. Connect each key to a UI function in your app. Confirm the conversion on the server.']
];

export default function SDKSetup({ experimentId, keys, compact = false }) {
  const guest = Boolean(useUser()?.expires_at);
  const [tab, setTab] = useState('server');
  const base = new URL(API_BASE, window.location.origin).href.replace(/\/$/, '');
  const examples = sdkExamples(base, experimentId, keys);
  const installation = <>
    <div className="sdk-install"><code>{installCommand}</code><CopyButton text={installCommand} /></div>
    {compact && <a href={'/' + sdkFile} download={sdkFile}>Download SDK ↓</a>}
  </>;
  return <section className="card sdk-setup">
    {compact ? <>
      <div className="sdk-actions">
        <div className="sdk-title"><span aria-hidden="true">&lt;/&gt;</span>
          <div><h3>Developer integration</h3><small>JavaScript SDK · v0.2.0</small></div>
        </div>
        <WorkspaceKey compact />
        <CopyButton key={tab} text={examples[tab]} label={tab === 'server' ? 'Copy integration code' : 'Copy ' + options.find(o => o[0] === tab)[1] + ' code'} />
      </div>
      <details>
        <summary>Installation</summary>
        {guest && <p>These demo IDs are temporary. Create a workspace for live tracking and a server key.</p>}
        <p>Run in your application directory.</p>
        {installation}
      </details>
    </> : <>
      <div className="card-header">
        <div><div className="eyebrow">JAVASCRIPT SDK · v0.2.0</div><h3>Connect your application</h3></div>
        <a href={'/' + sdkFile} download={sdkFile} className="btn btn-primary">Download SDK ↓</a>
      </div>
      {installation}
      <WorkspaceKey />
    </>}
    <details>
      <summary>Integration code {compact ? '' : '· experiment #' + experimentId}</summary>
      <div className="source-tabs" role="group" aria-label="Integration examples">
        {options.map(([id, name]) => <button key={id} aria-pressed={tab === id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>{name}</button>)}
      </div>
      <p>{options.find(([id]) => id === tab)[2]}</p>
      <div className="sdk-code"><CopyButton key={tab} text={examples[tab]} /><pre><code>{examples[tab]}</code></pre></div>
      <p>{tab === 'web' ? 'HTTPS and Web Crypto required.' : 'Node.js 18+.'} Set <code>EXPERIMENT_API_URL</code> to the API your server can reach. Keep <code>EXPERIMENT_RUNTIME_KEY</code> on the server. Handle tracking failures independently of the user’s action.</p>
    </details>
    {compact && <details>
      <summary>How tracking works</summary>
      <ol className="tracking-steps">
        <li><strong>Assign</strong>Pass a stable visitor ID. Show the experience that matches the key.</li>
        <li><strong>Expose</strong>Call <code>shown</code> after the experience appears.</li>
        <li><strong>Convert</strong>Call <code>completed</code> with the same assignment when the goal is confirmed.</li>
      </ol>
      <Link to="/integration">Open API guide →</Link>
    </details>}
  </section>;
}
SDKSetup.propTypes = { compact: PropTypes.bool, experimentId: PropTypes.number.isRequired, keys: PropTypes.arrayOf(PropTypes.string).isRequired };
