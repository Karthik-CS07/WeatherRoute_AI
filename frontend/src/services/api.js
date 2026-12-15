const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api';
const REQUEST_TIMEOUT_MS = 8000;

/**
 * Normalized base URL for all Django REST API requests.
 */
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, '');

/**
 * Shared HTTP request helper for Django REST endpoints.
 * Handles timeouts, non-OK responses, and invalid JSON gracefully.
 */
export async function apiRequest(endpoint, options = {}) {
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
      ...options,
      signal: options.signal ?? controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const payload = isJson ? await response.json() : await response.text();

    if (!response.ok) {
      const errorMessage =
        typeof payload === 'object' && payload !== null && payload.message
          ? payload.message
          : `Request failed with status ${response.status}`;
      const error = new Error(errorMessage);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    return payload;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Request timed out while contacting the WeatherRoute AI backend.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Queries the Django health-check endpoint: GET /api/health/
 */
export function fetchBackendHealth() {
  return apiRequest('/health/', { method: 'GET' });
}
