import { Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { useSession } from '../contexts/userHooks';
import Brand from './Brand';

export default function Layout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const guide = pathname === '/integration';

  const handleLogout = async () => {
    setBusy(true);
    setError('');
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch {
      setBusy(false);
      setError('Sign out failed. Your session may still be active. Please retry.');
    }
  };

  return (
    <>
      <header className="navbar">
        <Brand/>
        <nav className="navbar-links" aria-label="Workspace">
          <Link to="/workspace" aria-current={!guide ? 'page' : undefined}>Experiments</Link>
          <Link to="/integration" aria-current={guide ? 'page' : undefined}>API guide</Link>
        </nav>
        <div className="navbar-actions">
          {user && <span className="navbar-user">
            <span>{user.email}</span>
            <span className="navbar-role-badge">{user.role}</span>
          </span>}
          <button id="logout-btn" disabled={busy} className="btn btn-secondary btn-sm" onClick={handleLogout}>Sign out</button>
        </div>
      </header>
      {error && <p role="alert" className="error-msg">{error}</p>}
      <Outlet />
    </>
  );
}
