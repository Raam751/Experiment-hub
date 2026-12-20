import { useState } from 'react';
import { Link } from 'react-router-dom';
import Brand from '../components/Brand';
import { useUser } from '../contexts/userHooks';
import './LandingPage.css';

function Arrow() {
  return <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12h16m-7-7 7 7-7 7"/>
  </svg>;
}

const steps = [
  ['Define your test', 'Choose two experiences and the action that counts as success.',
    <path key="split" d="M8 24h7c9 0 7-12 16-12h9m-5-5 5 5-5 5M15 24c9 0 7 12 16 12h9m-5-5 5 5-5 5"/>],
  ['Connect your app', 'Use the SDK to assign visitors and record what they see.',
    <path key="code" d="m15 13-11 11 11 11m18-22 11 11-11 11M28 6l-8 36"/>],
  ['Compare outcomes', 'See conversion rates side by side and record your decision.',
    <path key="chart" d="M6 6v35h36M14 34v-9m10 9V18m10 16V10"/>],
];

const cases = [
  { label: 'Checkout', question: 'Will a shorter form lead to more purchases?', metric: 'Completed payments', names: ['Full checkout form', 'Mobile number only'], counts: [287, 318] },
  { label: 'Onboarding', question: 'Does a guided start help learners finish a lesson?', metric: 'First lessons completed', names: ['Course catalogue', 'Guided first lesson'], counts: [153, 201] },
  { label: 'Streaming', question: 'Which thumbnail gets more viewers to press play?', metric: 'Videos started', names: ['Landscape artwork', 'Character close-up'], counts: [128, 111] },
];

export default function LandingPage() {
  const [example, setExample] = useState(cases[0]);
  const [menu, setMenu] = useState(false);
  const signedIn = Boolean(useUser());
  return <div className="landing">
    <header className="landing-nav">
      <Brand/>
      <nav id="site-links" className={menu ? 'open' : ''} aria-label="Main navigation" onClick={() => setMenu(false)}>
        <a href="#workflow">How it works</a>
        <a href="#examples">Examples</a>
        <a href="https://github.com/Raam751/Experiment-hub/tree/main/sdk/javascript">Developer guide <span aria-hidden="true">↗</span></a>
      </nav>
      <Link className="nav-action" to={signedIn ? '/workspace' : '/login'}>{signedIn ? 'Workspace' : 'Sign in'} <Arrow/></Link>
      <button className="mobile-nav" aria-controls="site-links" aria-expanded={menu} onClick={() => setMenu(!menu)} aria-label="Menu">
        <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={menu ? 'M4 4l16 16M4 20 20 4' : 'M2 8h20M2 16h20'}/></svg>
      </button>
    </header>
    <main>
      <section className="landing-hero">
        <div className="print-art" aria-hidden="true" />
        <div className="hero-content">
          <div className="print-label">A/B testing platform</div>
          <h1>Two versions.<br/><em>One decision.</em></h1>
          <p>Run A/B tests on your product, track real conversions, and see which experience works better.</p>
          <div className="hero-actions">
            <Link className="ink-action" to="/workspace">Open workspace <Arrow/></Link>
            <a className="learn-link" href="#examples">See an example <Arrow/></a>
          </div>
        </div>
      </section>
      <section className="landing-steps" id="workflow" aria-label="How it works">
        {steps.map(([title, body, drawing]) => <article key={title}>
          <svg width="40" height="40" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawing}</svg>
          <div><h2>{title}</h2><p>{body}</p></div>
        </article>)}
      </section>
      <section className="print-examples" id="examples">
        <div>
          <div className="print-label">Example experiments</div>
          <h2>What would you test?</h2>
          <div className="example-switch" role="group" aria-label="Choose an example">
            {cases.map(item => <button type="button" key={item.label} aria-pressed={item === example} onClick={() => setExample(item)}>{item.label}</button>)}
          </div>
          <p>Every example uses simulated data from 1,000 visitors split evenly between two versions.</p>
        </div>
        <article aria-live="polite">
          <h3>{example.question}</h3>
          <p>{example.metric} per 500 visitors</p>
          {example.names.map((name,i) => <div key={name} className="example-bar">
            <div><strong>{i === 0 ? 'A' : 'B'}</strong> {name} <b>{example.counts[i]} · {(example.counts[i]/5).toFixed(1)}%</b></div>
            <div><span style={{width: example.counts[i]/5+'%'}}/></div>
          </div>)}
        </article>
      </section>
    </main>
    <footer className="landing-footer">
      <Brand/>
      <a className="art-credit" href="https://www.metmuseum.org/art/collection/search/45434">After Hokusai’s <i>The Great Wave</i> · The Met</a>
      <a href="https://github.com/Raam751/Experiment-hub">GitHub ↗</a>
      <Link to="/workspace">Open workspace <Arrow/></Link>
    </footer>
  </div>;
}
