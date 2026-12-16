import { getCheckpointRiskColor, isValidLatLng } from './mapGeometry.js';

export const DEFAULT_DEPARTURE_OFFSETS = [0, 1, 2, 4, 6, 12];

/**
 * Format a departure offset (hours) for display.
 */
export function formatDepartureOffset(offsetHours) {
  if (offsetHours === 0) {
    return '0h (Current)';
  }
  return `+${offsetHours}h`;
}

/**
 * Resolve the currently selected scenario object from advisor API data.
 */
export function getSelectedScenario(advisorData, selectedScenarioId) {
  const scenarios = advisorData?.scenarios;
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    return null;
  }

  return (
    scenarios.find((s) => s.scenario_id === selectedScenarioId) ||
    scenarios.find((s) => s.scenario_id === advisorData.recommended_scenario_id) ||
    scenarios[0]
  );
}

/**
 * Find the route assessment inside a scenario matching routeId (or fallback to best route).
 */
export function getScenarioRouteResult(scenario, routeId) {
  const routes = scenario?.routes;
  if (!Array.isArray(routes) || routes.length === 0) {
    return null;
  }
  return routes.find((r) => r.route_id === routeId) || routes[0];
}

/**
 * Convert a scenario route's checkpoint_assessments into Leaflet-compatible map checkpoints.
 * Keeps original Phase 3-5 ETA data untouched.
 */
export function buildScenarioMapCheckpoints(scenarioRoute) {
  const raw = scenarioRoute?.checkpoint_assessments;
  if (!Array.isArray(raw) || raw.length === 0) {
    return [];
  }

  return raw
    .filter((cp) => cp && isValidLatLng(cp.latitude, cp.longitude))
    .map((cp) => {
      const riskLevel = cp.risk_assessment?.risk_level || 'UNKNOWN';
      return {
        ...cp,
        risk_level: riskLevel,
        forecast_time: cp.weather?.forecast_time || null,
        marker_colors: getCheckpointRiskColor(riskLevel),
      };
    })
    .sort((a, b) => (a.checkpoint_order || 0) - (b.checkpoint_order || 0));
}
