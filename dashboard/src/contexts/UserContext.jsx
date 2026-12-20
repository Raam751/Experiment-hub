import { useCallback, useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { UserContext } from './userHooks';
import { getSession, login, logout, startDemo } from '../api';

const anonymous = { user: null, checking: false, error: '' };

export function UserProvider({ children }) {
  const [session, setSession] = useState({ ...anonymous, checking: true });
  const version = useRef(0);
  const channel = useRef(null);

  const refresh = useCallback(async () => {
    const check = ++version.current;
    setSession({ ...anonymous, checking: true });
    try {
      const user = await getSession();
      if (version.current === check) setSession({ ...anonymous, user });
    } catch (error) {
      if (version.current === check) setSession({ ...anonymous, error: error.message });
    }
  }, []);

  useEffect(() => {
    refresh();
    const expire = () => {
      version.current++;
      setSession(anonymous);
    };
    const restore = event => { if (event.persisted) refresh(); };
    window.addEventListener('session-expired', expire);
    window.addEventListener('pageshow', restore);
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('experimenthub-session');
      channel.current.onmessage = refresh;
    }
    const activeChannel = channel.current;
    return () => {
      activeChannel?.close();
      window.removeEventListener('session-expired', expire);
      window.removeEventListener('pageshow', restore);
    };
  }, [refresh]);

  useEffect(() => {
    if (!session.user?.expires_at) return;
    const timer = setTimeout(refresh, Math.max(0, Date.parse(session.user.expires_at) - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [session.user, refresh]);

  async function signIn(email, password) {
    await login(email, password);
    await confirmSession();
  }

  async function tryDemo() {
    const { experimentId } = await startDemo();
    await confirmSession();
    return experimentId;
  }

  async function confirmSession() {
    // Confirm the browser accepted the cookie before rendering protected routes.
    const user = await getSession();
    if (!user) throw new Error('Session cookie unavailable. Check the dashboard and API cookie settings.');
    version.current++;
    setSession({ ...anonymous, user });
    channel.current?.postMessage('changed');
  }

  async function signOut() {
    await logout();
    version.current++;
    setSession(anonymous);
    channel.current?.postMessage('changed');
  }

  return <UserContext.Provider value={{ ...session, refresh, signIn, signOut, tryDemo }}>{children}</UserContext.Provider>;
}

UserProvider.propTypes = { children: PropTypes.node.isRequired };
