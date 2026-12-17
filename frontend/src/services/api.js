import { extractSafeApiErrorMessage, normalizeNetworkError } from '../utils/apiErrorUtils';
import { createCoalescedHealthFetcher, createCoalescedRequest } from '../utils/healthUtils';

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api';
const DEFAULT_TIMEOUT_MS = 15000;
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function resolveApiBaseUrl() {
  const configured = (import.meta.env?.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
  if (
    import.meta.env?.DEV &&
    typeof window !== 'undefined' &&
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/api$/i.test(configured)
  ) {
    // Use Vite's same-origin /api proxy in local dev so HttpOnly SameSite=Lax cookies
    // persist cleanly regardless of whether the browser opened localhost or 127.0.0.1.
    return '/api';
  }
  return configured;
}

/**
 * Normalized base URL for all Django REST API requests.
 */
export const API_BASE_URL = resolveApiBaseUrl();

let inMemoryCsrfToken = null;
let unauthorizedHandler = null;
const backendReachableListeners = new Set();

export function subscribeBackendReachable(listener) {
  if (typeof listener !== 'function') {
    return () => {};
  }
  backendReachableListeners.add(listener);
  return () => backendReachableListeners.delete(listener);
}

function notifyBackendReachable() {
  for (const listener of backendReachableListeners) {
    try {
      listener();
    } catch {
      // Ignore subscriber errors so API calls never fail due to health listeners.
    }
  }
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

export function setCsrfToken(token) {
  inMemoryCsrfToken = typeof token === 'string' && token.trim() ? token.trim() : null;
}

function readCsrfCookie() {
  if (typeof document === 'undefined' || !document.cookie) {
    return null;
  }
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('csrftoken='));
  if (!match) {
    return null;
  }
  return decodeURIComponent(match.slice('csrftoken='.length));
}

async function ensureCsrfToken() {
  const existing = inMemoryCsrfToken || readCsrfCookie();
  if (existing) {
    inMemoryCsrfToken = existing;
    return existing;
  }
  const resp = await apiRequest('/auth/csrf/', {
    method: 'GET',
    skipAuthHandling: true,
  });
  if (resp?.csrfToken) {
    setCsrfToken(resp.csrfToken);
  }
  return inMemoryCsrfToken || readCsrfCookie();
}

/**
 * Shared HTTP request helper for Django REST endpoints.
 * Sends credentials for HttpOnly session auth, attaches CSRF tokens on mutations,
 * and handles timeouts, non-OK responses, and invalid JSON gracefully.
 */
export async function apiRequest(endpoint, options = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipAuthHandling = false,
    ...fetchOptions
  } = options;
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  const method = (fetchOptions.method || 'GET').toUpperCase();

  let csrfHeader = {};
  if (UNSAFE_METHODS.has(method) && normalizedPath !== '/auth/csrf/') {
    const token = await ensureCsrfToken();
    if (token) {
      csrfHeader = { 'X-CSRFToken': token };
    }
  }

  const controller = new AbortController();
  let didTimeout = false;
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      credentials: 'include',
      ...fetchOptions,
      method,
      headers: {
        Accept: 'application/json',
        ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
        ...csrfHeader,
        ...fetchOptions.headers,
      },
      signal: fetchOptions.signal ?? controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    let payload = '';
    if (isJson) {
      const rawText = await response.text();
      if (rawText.trim()) {
        try {
          payload = JSON.parse(rawText);
        } catch {
          if (response.ok) {
            throw new Error('Received an invalid JSON response from the WeatherRoute AI server.');
          }
          payload = '';
        }
      } else {
        payload = {};
      }
    } else {
      payload = await response.text();
    }

    if (typeof payload === 'object' && payload !== null && payload.csrfToken) {
      setCsrfToken(payload.csrfToken);
    }

    if (!response.ok) {
      if (response.status === 401 && !skipAuthHandling && unauthorizedHandler) {
        unauthorizedHandler();
      }
      const errorMessage = extractSafeApiErrorMessage({
        status: response.status,
        payload,
      });
      const error = new Error(errorMessage);
      error.status = response.status;
      error.payload = payload;
      throw error;
    }

    if (normalizedPath !== '/health/') {
      notifyBackendReachable();
    }

    return payload;
  } catch (error) {
    if (error.name === 'AbortError') {
      if (didTimeout) {
        const timeoutErr = new Error(
          'Request timed out while contacting the WeatherRoute AI backend.'
        );
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      const cancelErr = new Error('Request was cancelled before completion.');
      cancelErr.isCancelled = true;
      throw cancelErr;
    }
    throw normalizeNetworkError(error);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Auth & Session API helpers
 */
export const fetchCsrfToken = createCoalescedRequest(() =>
  apiRequest('/auth/csrf/', { method: 'GET', timeoutMs: 10000, skipAuthHandling: true })
);

export function registerAccount({ username, email, password, confirmPassword }) {
  return apiRequest('/auth/register/', {
    method: 'POST',
    skipAuthHandling: true,
    body: JSON.stringify({
      username,
      email,
      password,
      confirm_password: confirmPassword,
    }),
  });
}

export function loginAccount({ username, password }) {
  return apiRequest('/auth/login/', {
    method: 'POST',
    skipAuthHandling: true,
    body: JSON.stringify({ username, password }),
  });
}

export function logoutAccount() {
  return apiRequest('/auth/logout/', {
    method: 'POST',
    skipAuthHandling: true,
  });
}

export const fetchCurrentUser = createCoalescedRequest(() =>
  apiRequest('/auth/me/', {
    method: 'GET',
    timeoutMs: 12000,
    skipAuthHandling: true,
  })
);

/**
 * User History API helpers
 */
export function fetchHistorySummary() {
  return apiRequest('/history/summary/', { method: 'GET' });
}

export function fetchRouteHistory({ page = 1, pageSize = 10 } = {}) {
  const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  return apiRequest(`/history/routes/?${qs.toString()}`, { method: 'GET' });
}

export function fetchRouteHistoryDetail(id) {
  return apiRequest(`/history/routes/${id}/`, { method: 'GET' });
}

export function deleteRouteHistory(id) {
  return apiRequest(`/history/routes/${id}/`, { method: 'DELETE' });
}

export function fetchRecommendationHistory({ page = 1, pageSize = 10 } = {}) {
  const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  return apiRequest(`/history/recommendations/?${qs.toString()}`, { method: 'GET' });
}

export function deleteRecommendationHistory(id) {
  return apiRequest(`/history/recommendations/${id}/`, { method: 'DELETE' });
}

export function fetchSimulationHistory({ page = 1, pageSize = 10 } = {}) {
  const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  return apiRequest(`/history/simulations/?${qs.toString()}`, { method: 'GET' });
}

export function deleteSimulationHistory(id) {
  return apiRequest(`/history/simulations/${id}/`, { method: 'DELETE' });
}

/**
 * Active Workspace Persistence & Recovery API helpers
 */
export const fetchWorkspace = createCoalescedRequest(() =>
  apiRequest('/workspace/', { method: 'GET', timeoutMs: 20000 })
);

export function saveWorkspace({
  baseVersion = null,
  forceOverwrite = false,
  origin = '',
  destination = '',
  departureInput = '',
  loadProfile = 'STANDARD_TRUCK',
  selectedRouteId = '',
  payload = {},
}) {
  return apiRequest('/workspace/', {
    method: 'PUT',
    timeoutMs: 20000,
    body: JSON.stringify({
      base_version: baseVersion,
      force_overwrite: Boolean(forceOverwrite),
      origin,
      destination,
      departure_input: departureInput,
      load_profile: loadProfile,
      selected_route_id: selectedRouteId,
      payload,
    }),
  });
}

export function clearServerWorkspace() {
  return apiRequest('/workspace/', { method: 'DELETE', timeoutMs: 12000 });
}

/**
 * Queries the Django health-check endpoint: GET /api/health/
 * Coalesces overlapping in-flight checks so StrictMode double-mounts or rapid
 * triggers do not spawn duplicate sockets.
 */
export const fetchBackendHealth = createCoalescedHealthFetcher(() =>
  apiRequest('/health/', {
    method: 'GET',
    timeoutMs: 8000,
    credentials: 'omit',
    skipAuthHandling: true,
  })
);

/**
 * Generates up to 3 genuine driving routes via Django Mapbox integration: POST /api/routing/routes/
 */
export function generateRoutes({ origin, destination, departureDatetime }) {
  const payload = {
    origin,
    destination,
  };

  if (departureDatetime) {
    payload.departure_datetime = departureDatetime;
  }

  return apiRequest('/routing/routes/', {
    method: 'POST',
    timeoutMs: 25000,
    body: JSON.stringify(payload),
  });
}

/**
 * Generates route weather checkpoints and ETA-matched Open-Meteo forecasts:
 * POST /api/weather/route-checkpoints/
 */
export function fetchRouteWeatherCheckpoints({
  routeId,
  geometry,
  distanceMiles,
  durationSeconds,
  departureDatetime,
}) {
  return apiRequest('/weather/route-checkpoints/', {
    method: 'POST',
    timeoutMs: 25000,
    body: JSON.stringify({
      route_id: routeId,
      geometry,
      distance_miles: distanceMiles,
      duration_seconds: durationSeconds,
      departure_datetime: departureDatetime,
    }),
  });
}

/**
 * Evaluates load-sensitive weather risk across a route's checkpoints:
 * POST /api/risk/assess-route/
 */
export function assessRouteRisk({
  routeId,
  checkpoints,
  loadProfile,
  origin,
  destination,
  departureDatetime,
  routeHistoryId,
  routeName,
  distanceMiles,
  durationMinutes,
}) {
  return apiRequest('/risk/assess-route/', {
    method: 'POST',
    timeoutMs: 20000,
    body: JSON.stringify({
      route_id: routeId,
      checkpoints,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
      ...(origin ? { origin } : {}),
      ...(destination ? { destination } : {}),
      ...(departureDatetime ? { departure_datetime: departureDatetime } : {}),
      ...(routeHistoryId ? { route_history_id: routeHistoryId } : {}),
      ...(routeName ? { route_name: routeName } : {}),
      ...(distanceMiles !== undefined ? { distance_miles: distanceMiles } : {}),
      ...(durationMinutes !== undefined ? { duration_minutes: durationMinutes } : {}),
    }),
  });
}

/**
 * Evaluates and ranks route alternatives using Phase 4 risk assessments:
 * POST /api/recommendations/evaluate/
 */
export function evaluateRouteRecommendations({
  routes,
  loadProfile,
  origin,
  destination,
  departureDatetime,
  routeHistoryId,
}) {
  return apiRequest('/recommendations/evaluate/', {
    method: 'POST',
    timeoutMs: 20000,
    body: JSON.stringify({
      routes,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
      ...(origin ? { origin } : {}),
      ...(destination ? { destination } : {}),
      ...(departureDatetime ? { departure_datetime: departureDatetime } : {}),
      ...(routeHistoryId ? { route_history_id: routeHistoryId } : {}),
    }),
  });
}

/**
 * Fetches 0-48h hourly Open-Meteo forecasts and per-hour Phase 4 risk assessments:
 * POST /api/weather/route-forecast/
 */
export function fetchRouteForecastWindow({
  routeId,
  checkpoints,
  horizonHours = 48,
  referenceDatetime,
  loadProfile,
}) {
  return apiRequest('/weather/route-forecast/', {
    method: 'POST',
    timeoutMs: 30000,
    body: JSON.stringify({
      route_id: routeId,
      checkpoints,
      horizon_hours: horizonHours,
      ...(referenceDatetime ? { reference_datetime: referenceDatetime } : {}),
      ...(loadProfile ? { load_profile: loadProfile } : {}),
    }),
  });
}

/**
 * Evaluates departure-time scenarios across route alternatives:
 * POST /api/departure-advisor/evaluate/
 */
export function evaluateDepartureAdvisor({
  routes,
  checkpointsByRoute,
  departureDatetime,
  loadProfile,
  scenarioOffsets,
}) {
  return apiRequest('/departure-advisor/evaluate/', {
    method: 'POST',
    timeoutMs: 45000,
    body: JSON.stringify({
      routes,
      ...(checkpointsByRoute ? { checkpoints_by_route: checkpointsByRoute } : {}),
      departure_datetime: departureDatetime,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
      ...(scenarioOffsets ? { scenario_offsets: scenarioOffsets } : {}),
    }),
  });
}

/**
 * Executes an isolated What-If simulation on the Django backend:
 * POST /api/simulations/what-if/
 */
export function runWhatIfSimulation({
  simulationName,
  routes,
  selectedRouteIds,
  baselineAssessments,
  loadProfile,
  departureDelayHours,
  weatherOverrides,
  affectedCheckpointIds,
  applyToAllCheckpoints,
  origin,
  destination,
  routeHistoryId,
}) {
  return apiRequest('/simulations/what-if/', {
    method: 'POST',
    timeoutMs: 45000,
    body: JSON.stringify({
      simulation_name: simulationName,
      routes,
      ...(selectedRouteIds ? { selected_route_ids: selectedRouteIds } : {}),
      baseline_assessments: baselineAssessments,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
      departure_delay_hours: departureDelayHours ?? 0,
      weather_overrides: weatherOverrides || {},
      affected_checkpoint_ids: affectedCheckpointIds || [],
      apply_to_all_checkpoints: applyToAllCheckpoints ?? true,
      ...(origin ? { origin } : {}),
      ...(destination ? { destination } : {}),
      ...(routeHistoryId ? { route_history_id: routeHistoryId } : {}),
    }),
  });
}

/**
 * Identifies concentrated HIGH/SEVERE weather-risk hotspots for a route:
 * POST /api/risk/hotspots/
 */
export function analyzeRiskHotspots({
  routeId,
  checkpoints,
  loadProfile,
  maxGroupingGapMiles,
}) {
  return apiRequest('/risk/hotspots/', {
    method: 'POST',
    body: JSON.stringify({
      route_id: routeId,
      checkpoints,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
      ...(maxGroupingGapMiles ? { max_grouping_gap_miles: maxGroupingGapMiles } : {}),
    }),
  });
}

/**
 * Evaluates independent weather-data reliability/completeness for route checkpoints:
 * POST /api/weather/data-confidence/
 */
export function evaluateWeatherDataConfidence({
  routeId,
  checkpoints,
  referenceDatetime,
}) {
  return apiRequest('/weather/data-confidence/', {
    method: 'POST',
    body: JSON.stringify({
      route_id: routeId,
      checkpoints,
      ...(referenceDatetime ? { reference_datetime: referenceDatetime } : {}),
    }),
  });
}
