import PropTypes from 'prop-types';
import { Navigate } from 'react-router-dom';
import { useSession } from '../contexts/userHooks';

export default function ProtectedRoute({ children }) {
  const { user, checking, error, refresh } = useSession();
  if (checking) return <p role="status" className="empty-state">Checking session…</p>;
  if (error) return <div className="empty-state" role="alert">
    {error} <button className="text-button" onClick={refresh}>Retry</button>
  </div>;
  return user ? children : <Navigate to="/login" replace />;
}

ProtectedRoute.propTypes = { children: PropTypes.node.isRequired };
