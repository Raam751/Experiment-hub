import { useState } from 'react';
import PropTypes from 'prop-types';

export default function HomepageExperience({ treatment, active, busy, converted, onComplete, onCta }) {
  const [signupOpen, setSignupOpen] = useState(false);
  const [section, setSection] = useState('Overview');
  const [name, setName] = useState('Demo visitor');
  function openSignup() { setSignupOpen(true); onCta(); }
  return <div className={`homepage-sample ${treatment ? 'homepage-treatment' : 'homepage-control'}`}>
    <header className="sample-header"><strong>Folio<span> / work together</span></strong>
      {treatment ? <div className="sample-navigation"><div className="sample-menu-grid">{[['Product','Plan your projects'],['Solutions','Find your workflow'],['Pricing','Choose your plan']].map(([title,description]) => <button key={title} onClick={() => setSection(title)}><strong>{title}</strong><small>{description}</small></button>)}</div><button className="sample-signup" disabled={!active || busy || converted} onClick={openSignup}>Create account →</button></div> : <nav className="sample-nav-links" aria-label="Current homepage navigation">{['Product','Solutions','Pricing'].map(title => <button key={title} onClick={() => setSection(title)}>{title}</button>)}<button disabled={!active || busy || converted} onClick={openSignup}>Sign up</button></nav>}
    </header>
    <div className="sample-hero"><div className="eyebrow">ONE PLACE FOR YOUR NEXT IDEA</div><h3>Make room<br/>for better work.</h3><p>Bring your plans, projects, and team together. A calmer workspace for getting things done.</p><div className="sample-board" aria-label="Illustrative project board"><span>To plan<br/><b>Homepage refresh</b></span><span>In progress<br/><b>Welcome flow</b></span><span>Ready<br/><b>Launch checklist</b></span></div><p className="text-muted">{section === 'Overview' ? 'Both variants share the same product content. Only navigation changes.' : `${section}: illustrative content shared by both variants.`}</p></div>
    {converted ? <div className="signup-success" role="status"><strong>Demo signup completed ✓</strong><p>The simulated registration request succeeded and a demo conversion was recorded. No real account was created.</p></div> : signupOpen && <form className="sample-signup-form" onSubmit={async e => { e.preventDefault(); await onComplete(); }}><h4>Complete your demo signup</h4><p>Opening this form has not counted as a conversion. Submit it to simulate successful registration.</p><label className="field-label">Demo name<input className="form-input" required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label><p className="text-muted">Use a fictional name. It stays in this browser and is not sent to ExperimentHub.</p><button className="btn btn-primary" disabled={busy || !active || !name.trim()}>{busy ? 'Completing…' : 'Complete demo signup'}</button></form>}
  </div>;
}
HomepageExperience.propTypes = { treatment:PropTypes.bool.isRequired, active:PropTypes.bool.isRequired, busy:PropTypes.bool.isRequired, converted:PropTypes.bool.isRequired, onComplete:PropTypes.func.isRequired, onCta:PropTypes.func.isRequired };
