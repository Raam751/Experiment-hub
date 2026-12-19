import PropTypes from 'prop-types';
import { Navigate } from 'react-router-dom';
import { isLoggedIn } from '../api';

export default function ProtectedRoute({ children }) {
  if (!isLoggedIn()) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

ProtectedRoute.propTypes = {
  children: PropTypes.node.isRequired,
};
