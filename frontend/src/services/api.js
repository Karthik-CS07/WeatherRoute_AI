const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000/api';
const DEFAULT_TIMEOUT_MS = 15000;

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
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...fetchOptions } = options;
  const normalizedPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
        ...fetchOptions.headers,
      },
      ...fetchOptions,
      signal: fetchOptions.signal ?? controller.signal,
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
  return apiRequest('/health/', { method: 'GET', timeoutMs: 8000 });
}

/**
 * Resolves a location name via Django Mapbox geocoding endpoint: GET /api/routing/geocode/
 */
export function geocodeLocation(query) {
  const params = new URLSearchParams({ query });
  return apiRequest(`/routing/geocode/?${params.toString()}`, { method: 'GET' });
}

/**
 * Generates up to three alternative driving routes via Django: POST /api/routing/routes/
 */
export function generateRoutes({ origin, destination, departureDatetime }) {
  const body = {
    origin,
    destination,
    ...(departureDatetime ? { departure_datetime: departureDatetime } : {}),
  };

  return apiRequest('/routing/routes/', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Generates ordered route checkpoints with ETA-matched Open-Meteo forecasts:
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
    timeoutMs: 30000,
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
 * Assesses weather and load-sensitive risk across route checkpoints:
 * POST /api/risk/assess-route/
 */
export function assessRouteRisk({ routeId, checkpoints, loadProfile }) {
  return apiRequest('/risk/assess-route/', {
    method: 'POST',
    timeoutMs: 15000,
    body: JSON.stringify({
      route_id: routeId,
      checkpoints,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
    }),
  });
}

/**
 * Evaluates and ranks route alternatives using risk exposure & decision rules:
 * POST /api/recommendations/evaluate/
 */
export function evaluateRouteRecommendations({ routes, loadProfile }) {
  return apiRequest('/recommendations/evaluate/', {
    method: 'POST',
    timeoutMs: 15000,
    body: JSON.stringify({
      routes,
      ...(loadProfile ? { load_profile: loadProfile } : {}),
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
