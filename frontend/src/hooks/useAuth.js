import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchCsrfToken,
  fetchCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  setUnauthorizedHandler,
} from '../services/api';
import { isTransientHealthError } from '../utils/healthUtils';

/**
 * Manages secure HttpOnly session-backed authentication state without storing
 * credentials or session identifiers in localStorage.
 */
export function useAuth() {
  const [status, setStatus] = useState('loading'); // 'loading' | 'authenticated' | 'unauthenticated'
  const [user, setUser] = useState(null);
  const [authNotice, setAuthNotice] = useState(null);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const checkSession = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setStatus((prev) => (prev === 'authenticated' ? 'authenticated' : 'loading'));

    try {
      await fetchCsrfToken().catch(() => null);

      let data;
      try {
        data = await fetchCurrentUser();
      } catch (firstErr) {
        if (firstErr?.status !== 401 && isTransientHealthError(firstErr)) {
          await new Promise((r) => setTimeout(r, 400));
          data = await fetchCurrentUser();
        } else {
          throw firstErr;
        }
      }

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return data?.user || null;
      }

      if (data?.authenticated && data?.user) {
        setUser(data.user);
        setStatus('authenticated');
        return data.user;
      }
      setUser(null);
      setStatus('unauthenticated');
      return null;
    } catch {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return null;
      }
      setUser(null);
      setStatus('unauthenticated');
      return null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    checkSession();
    return () => {
      mountedRef.current = false;
    };
  }, [checkSession]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setStatus('unauthenticated');
      setAuthNotice('Your session has expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(async ({ username, password }) => {
    const res = await loginAccount({ username, password });
    setUser(res.user);
    setStatus('authenticated');
    setAuthNotice(null);
    return res;
  }, []);

  const register = useCallback(async ({ username, email, password, confirmPassword }) => {
    return registerAccount({ username, email, password, confirmPassword });
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAccount();
    } catch {
      // Even if session had already expired server-side, clear local auth state cleanly.
    } finally {
      setUser(null);
      setStatus('unauthenticated');
      setAuthNotice('You have been signed out.');
    }
  }, []);

  const clearAuthNotice = useCallback(() => setAuthNotice(null), []);

  return {
    status,
    user,
    authNotice,
    clearAuthNotice,
    checkSession,
    login,
    register,
    logout,
  };
}
