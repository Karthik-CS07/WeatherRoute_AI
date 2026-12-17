import { useCallback, useState } from 'react';
import { runWhatIfSimulation } from '../services/api';
import {
  buildWeatherOverridesPayload,
  validateSimulationInputs,
} from '../utils/simulationUtils';

/**
 * Manages isolated What-If Simulation state without mutating Phases 3-8 records.
 */
export function useWhatIfSimulation() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'loaded' | 'error'
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [simulationViewActive, setSimulationViewActive] = useState(false);

  const executeSimulation = useCallback(
    async ({
      simulationName,
      routes,
      weatherByRoute,
      departureDatetime,
      baselineLoadProfile = 'STANDARD_TRUCK',
      simulatedLoadProfile,
      departureDelayHours = 0,
      enabledOverrides,
      overrideValues,
      applyToAllCheckpoints = true,
      affectedCheckpointIds = [],
      origin,
      destination,
      routeHistoryId,
    }) => {
      if (status === 'loading') {
        return null;
      }

      const checkpointsByRoute = {};
      for (const route of routes || []) {
        const loaded = weatherByRoute?.[route.route_id]?.data;
        if (loaded?.checkpoints?.length) {
          checkpointsByRoute[route.route_id] = loaded.checkpoints;
        }
      }

      const hasBaselineCheckpoints =
        Array.isArray(routes) &&
        routes.length > 0 &&
        routes.every((r) => Boolean(checkpointsByRoute[r.route_id]?.length));

      const clientErr = validateSimulationInputs({
        routes,
        departureDatetime,
        departureDelayHours,
        enabledOverrides,
        overrideValues,
        applyToAllCheckpoints,
        affectedCheckpointIds,
        hasBaselineCheckpoints,
      });

      if (clientErr) {
        setValidationError(clientErr);
        return null;
      }

      setValidationError(null);
      setError(null);
      setStatus('loading');

      try {
        const weatherOverrides = buildWeatherOverridesPayload(
          enabledOverrides,
          overrideValues
        );

        const result = await runWhatIfSimulation({
          simulationName: simulationName?.trim() || 'Custom What-If Simulation',
          routes: routes.map((r) => ({
            route_id: r.route_id,
            route_name: r.route_name,
            distance_miles: r.distance_miles,
            duration_seconds: r.duration_seconds,
            duration_minutes: r.duration_minutes,
            geometry: r.geometry,
          })),
          baselineAssessments: {
            departure_datetime: departureDatetime || null,
            load_profile: baselineLoadProfile,
            checkpoints_by_route: checkpointsByRoute,
          },
          loadProfile: simulatedLoadProfile || baselineLoadProfile,
          departureDelayHours: Number(departureDelayHours || 0),
          weatherOverrides,
          affectedCheckpointIds: applyToAllCheckpoints ? [] : affectedCheckpointIds,
          applyToAllCheckpoints,
          origin,
          destination,
          routeHistoryId,
        });

        setData(result);
        setStatus('loaded');
        setSimulationViewActive(true);
        return result;
      } catch (err) {
        setData(null);
        setStatus('error');
        setError(err.message || 'Unable to complete What-If simulation.');
        setSimulationViewActive(false);
        return null;
      }
    },
    [status]
  );

  const enterSimulationView = useCallback(() => {
    if (data) {
      setSimulationViewActive(true);
    }
  }, [data]);

  const exitSimulationView = useCallback(() => {
    setSimulationViewActive(false);
  }, []);

  const resetSimulation = useCallback(() => {
    setStatus('idle');
    setData(null);
    setError(null);
    setValidationError(null);
    setSimulationViewActive(false);
  }, []);

  return {
    status,
    data,
    error,
    validationError,
    simulationViewActive,
    executeSimulation,
    enterSimulationView,
    exitSimulationView,
    resetSimulation,
  };
}
