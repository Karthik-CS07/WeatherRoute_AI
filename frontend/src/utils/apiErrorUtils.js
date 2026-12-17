/**
 * Extracts a safe, user-friendly error message from an HTTP response payload
 * without exposing raw HTML error pages, stack traces, or proxy jargon.
 */
export function extractSafeApiErrorMessage({ status, payload }) {
  if (payload && typeof payload === 'object') {
    const rawMsg =
      (typeof payload.message === 'string' && payload.message.trim()) ||
      (typeof payload.detail === 'string' && payload.detail.trim()) ||
      '';
    if (rawMsg && !rawMsg.startsWith('<')) {
      return rawMsg;
    }
  }

  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (
      trimmed &&
      !trimmed.startsWith('<') &&
      !trimmed.includes('Traceback (most recent call last)') &&
      trimmed.length <= 240
    ) {
      return trimmed;
    }
  }

  if (status === 401) {
    return 'Your session is missing or has expired. Please sign in again.';
  }
  if (status === 403) {
    return 'Security verification failed or access was denied. Refresh the page and retry.';
  }
  if (status === 404) {
    return 'The requested resource could not be found.';
  }
  if (status === 409) {
    return 'A newer update already exists on the server. Please resolve the conflict.';
  }
  if (status === 429) {
    return 'Too many requests were sent in a short window. Please wait a moment and retry.';
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return 'The WeatherRoute AI backend service is temporarily unavailable. Ensure the server is running and try again.';
  }

  return `Request failed with status ${status}. Please try again.`;
}

/**
 * Normalizes raw fetch network errors into consistent Error objects.
 */
export function normalizeNetworkError(error) {
  if (!error) {
    const err = new Error('Unable to reach the WeatherRoute AI backend.');
    err.isNetworkError = true;
    return err;
  }

  if (
    error instanceof TypeError ||
    error.message === 'Failed to fetch' ||
    error.message === 'Load failed' ||
    /NetworkError/i.test(error.message || '')
  ) {
    const err = new Error(
      'Unable to reach the WeatherRoute AI backend. Check your connection or confirm the server is running.'
    );
    err.isNetworkError = true;
    return err;
  }

  return error;
}
