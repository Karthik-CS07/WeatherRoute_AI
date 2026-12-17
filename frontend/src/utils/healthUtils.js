export const DEFAULT_HEALTH_RETRY_DELAY_MS = 600;

function defaultWait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Classifies whether a failed health-check error is likely transient
 * (timeout, connection reset, or local dev proxy upstream error) rather than
 * an explicit intentional request cancellation or non-transient 4xx failure.
 */
export function isTransientHealthError(error) {
  if (!error || error.isCancelled || error.isUnexpectedPayload) {
    return false;
  }
  if (error.isTimeout) {
    return true;
  }
  if (typeof error.status === 'number') {
    return error.status >= 500;
  }
  return true;
}

/**
 * Executes a health check with bounded retry on transient failures so a single
 * temporary timeout or proxy glitch does not immediately show "Backend Offline",
 * while consecutive genuine failures still surface accurately.
 */
export async function executeHealthCheckWithRetry({
  fetcher,
  maxRetries = 1,
  retryDelayMs = DEFAULT_HEALTH_RETRY_DELAY_MS,
  waitFn = defaultWait,
}) {
  let attempt = 0;

  while (true) {
    try {
      const data = await fetcher();
      if (data?.status !== 'success') {
        const err = new Error(
          data?.message || 'Backend returned an unexpected health status payload.'
        );
        err.isUnexpectedPayload = true;
        throw err;
      }
      return data;
    } catch (error) {
      if (attempt >= maxRetries || !isTransientHealthError(error)) {
        throw error;
      }
      attempt += 1;
      if (retryDelayMs > 0) {
        await waitFn(retryDelayMs);
      }
    }
  }
}

/**
 * Coalesces overlapping calls to an async health-check fetcher so React StrictMode
 * double-mounts or concurrent triggers share one in-flight request.
 */
export function createCoalescedHealthFetcher(fetcher) {
  let inFlightPromise = null;

  return () => {
    if (!inFlightPromise) {
      inFlightPromise = Promise.resolve()
        .then(() => fetcher())
        .finally(() => {
          inFlightPromise = null;
        });
    }
    return inFlightPromise;
  };
}

export const createCoalescedRequest = createCoalescedHealthFetcher;
