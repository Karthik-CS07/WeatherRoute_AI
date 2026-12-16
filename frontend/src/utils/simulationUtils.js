import { SIMULATION_OVERRIDE_FIELDS } from './constants.js';
import { getCheckpointRiskColor, isValidLatLng } from './mapGeometry.js';

/**
 * Build weather_overrides payload from enabled override flags and input values.
 */
export function buildWeatherOverridesPayload(enabledOverrides, overrideValues) {
  const payload = {};
  if (!enabledOverrides || !overrideValues) {
    return payload;
  }

  for (const field of SIMULATION_OVERRIDE_FIELDS) {
    if (enabledOverrides[field.key]) {
      const numeric = Number(overrideValues[field.key]);
      payload[field.key] = numeric;
    }
  }
  return payload;
}

/**
 * Validate simulation form inputs before sending to Django.
 */
export function validateSimulationInputs({
  routes,
  departureDatetime,
  departureDelayHours,
  enabledOverrides,
  overrideValues,
  applyToAllCheckpoints,
  affectedCheckpointIds,
  hasBaselineCheckpoints,
}) {
  if (!Array.isArray(routes) || routes.length === 0) {
    return 'Generate route alternatives before running a What-If simulation.';
  }

  const delay = Number(departureDelayHours ?? 0);
  if (!Number.isInteger(delay) || delay < 0 || delay > 48) {
    return 'Departure delay must be an integer between 0 and 48 hours.';
  }

  if ((delay > 0 || !hasBaselineCheckpoints) && !departureDatetime) {
    return 'A departure date & time is required in the route planner to simulate forecast shifts or generate baseline checkpoints.';
  }

  for (const field of SIMULATION_OVERRIDE_FIELDS) {
    if (enabledOverrides?.[field.key]) {
      const raw = overrideValues?.[field.key];
      const num = Number(raw);
      if (raw === '' || raw === null || raw === undefined || !Number.isFinite(num)) {
        return `${field.label} override must be a valid number.`;
      }
      if (num < field.min || num > field.max) {
        return `${field.label} override must be between ${field.min} and ${field.max} ${field.unit}.`;
      }
    }
  }

  const hasAnyOverride = SIMULATION_OVERRIDE_FIELDS.some(
    (f) => Boolean(enabledOverrides?.[f.key])
  );
  if (
    hasAnyOverride &&
    !applyToAllCheckpoints &&
    (!Array.isArray(affectedCheckpointIds) || affectedCheckpointIds.length === 0)
  ) {
    return 'Select at least one checkpoint or switch scope to All Checkpoints.';
  }

  return null;
}

/**
 * Look up a simulated route snapshot inside simulation response data.
 */
export function getSimulatedRouteById(simulationData, routeId) {
  const simRoutes = simulationData?.simulated?.routes;
  if (!Array.isArray(simRoutes) || simRoutes.length === 0) {
    return null;
  }
  return simRoutes.find((r) => r.route_id === routeId) || simRoutes[0];
}

/**
 * Convert a simulated route's checkpoints into Leaflet-compatible map checkpoints.
 */
export function buildSimulationMapCheckpoints(simulatedRoute) {
  const raw = simulatedRoute?.checkpoints;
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
