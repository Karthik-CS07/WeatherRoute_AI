import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBackendHealth, subscribeBackendReachable } from '../services/api';
import { executeHealthCheckWithRetry } from '../utils/healthUtils';

/**
 * Manages live health check status against the Django backend API.
 * Prevents overlapping StrictMode requests, retries once on transient failures,
 * tracks latest request order, and re-verifies automatically if other API calls
 * succeed while the indicator is in an offline state.
 */
export function useBackendHealth() {
  const [state, setState] = useState({
    status: 'checking', // 'checking' | 'connected' | 'error'
    message: 'Checking backend connection...',
    error: null,
    lastChecked: null,
  });

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const statusRef = useRef(state.status);
  statusRef.current = state.status;

  const checkHealth = useCallback(async ({ silent = false } = {}) => {
    const requestId = ++requestIdRef.current;

    if (!silent) {
      setState((prev) => ({
        ...prev,
        status: prev.status === 'connected' ? 'connected' : 'checking',
        error: null,
      }));
    }

    try {
      const data = await executeHealthCheckWithRetry({
        fetcher: fetchBackendHealth,
        maxRetries: 1,
      });

      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }

      setState({
        status: 'connected',
        message: data?.message || 'WeatherRoute AI backend is running',
        error: null,
        lastChecked: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      if (!mountedRef.current || requestId !== requestIdRef.current || err?.isCancelled) {
        return;
      }

      setState({
        status: 'error',
        message: 'Unable to reach WeatherRoute AI backend.',
        error: err.message || 'Network or CORS error occurred.',
        lastChecked: new Date().toLocaleTimeString(),
      });
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    checkHealth();

    // If an application API request succeeds while the health badge showed offline
    // (for example after a transient health timeout), re-verify /api/health/ cleanly.
    const unsubscribe = subscribeBackendReachable(() => {
      if (statusRef.current === 'error') {
        checkHealth({ silent: true });
      }
    });

    return () => {
      mountedRef.current = false;
      unsubscribe();
    };
  }, [checkHealth]);

  return {
    ...state,
    refresh: () => checkHealth(),
  };
}
