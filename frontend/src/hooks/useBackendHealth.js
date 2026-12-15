import { useCallback, useEffect, useState } from 'react';
import { fetchBackendHealth } from '../services/api';

/**
 * Manages live health check status against the Django backend API.
 */
export function useBackendHealth() {
  const [state, setState] = useState({
    status: 'checking', // 'checking' | 'connected' | 'error'
    message: 'Checking backend connection...',
    error: null,
    lastChecked: null,
  });

  const checkHealth = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      status: 'checking',
      error: null,
    }));

    try {
      const data = await fetchBackendHealth();
      const isHealthy = data?.status === 'success';

      setState({
        status: isHealthy ? 'connected' : 'error',
        message: data?.message || 'Unexpected health response from backend.',
        error: isHealthy ? null : 'Backend returned an unexpected status payload.',
        lastChecked: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setState({
        status: 'error',
        message: 'Unable to reach WeatherRoute AI backend.',
        error: err.message || 'Network or CORS error occurred.',
        lastChecked: new Date().toLocaleTimeString(),
      });
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return {
    ...state,
    refresh: checkHealth,
  };
}
