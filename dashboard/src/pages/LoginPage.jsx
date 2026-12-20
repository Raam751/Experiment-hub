import { useState } from 'react';
import Brand from '../components/Brand';
import { Navigate, useNavigate } from 'react-router-dom';
import { register } from '../api';
import { useSession } from '../contexts/userHooks';

export default function LoginPage() {
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { user, signIn } = useSession();
  if (user) {
    return <Navigate to="/workspace" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (isRegister) {
        await register(email, password);
      }
      await signIn(email, password);
      navigate('/workspace', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="print-art" aria-hidden="true" />
      <div className="login-card">
        <Brand/>
        <h1 className="login-title">{isRegister ? 'Create an account' : 'Welcome back'}</h1>
        <p className="login-subtitle">{isRegister ? 'Join the workspace as a viewer.' : 'Sign in to your experiment workspace.'}</p>
        {error && <div className="error-msg">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">Email</label>
            <input id="login-email" className="form-input" type="email" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="login-password">Password</label>
            <input id="login-password" className="form-input" type="password" value={password}
              onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
          </div>
          <button id="login-submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}
            disabled={loading}>
            {loading ? <span className="spinner" /> : isRegister ? 'Create Account' : 'Sign In'}
          </button>
        </form>
        {import.meta.env.VITE_DISABLE_REGISTRATION !== 'true' && <p style={{ textAlign: 'center', marginTop: 16, color: 'var(--text-muted)', fontSize: '0.85rem' }}>
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button type="button" className="text-button" onClick={() => { setIsRegister(!isRegister); setError(''); }}
            style={{ color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>
            {isRegister ? 'Sign In' : 'Register'}
          </button>
        </p>}
        {isRegister && <p className="text-muted">New accounts have viewer access. An administrator must grant editing access.</p>}
      </div>
    </div>
  );
}
