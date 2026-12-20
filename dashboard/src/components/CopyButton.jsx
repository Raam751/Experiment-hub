import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';

export default function CopyButton({ text, label = 'Copy' }) {
  const [state, setState] = useState('ready');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('ready'), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  return <>
    <button type="button" className="btn btn-secondary btn-sm" aria-live="polite" onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState('copied'); }
      catch { setState('manual'); }
    }}>
      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="7" y="7" width="11" height="11" rx="2"/><path d="M13 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h1"/>
      </svg>
      {state === 'copied' ? 'Copied ✓' : label}
    </button>
    {state === 'manual' && <textarea className="form-input" aria-label={label + ' manually'} rows={5} readOnly value={text} onFocus={e => e.target.select()} />}
  </>;
}
CopyButton.propTypes = { text: PropTypes.string.isRequired, label: PropTypes.string };
