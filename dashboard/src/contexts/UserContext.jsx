import PropTypes from 'prop-types';
import { UserContext } from './userHooks';
import { getStoredUser } from '../api';


export function UserProvider({ children }) {
  const user = getStoredUser();
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

UserProvider.propTypes = {
  children: PropTypes.node.isRequired,
};
