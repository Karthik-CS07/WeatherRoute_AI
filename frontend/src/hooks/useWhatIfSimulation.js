import { useCallback, useState } from 'react';
import { runWhatIfSimulation } from '../services/api';
import {
  buildWeatherOverridesPayload,
  validateSimulationInputs,
} from '../utils/simulationUtils';
import { buildDefaultSimulationControls } from '../utils/workspaceUtils';

/**
 * Manages isolated What-If Simulation state and controls without mutating Phases 3-8 records.
 */
export function useWhatIfSimulation() {
  const initialControls = buildDefaultSimulationControls('STANDARD_TRUCK');

  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'loaded' | 'error'
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [simulationViewActive, setSimulationViewActive] = useState(false);

  const [simulationName, setSimulationName] = useState(initialControls.simulationName);
  const [simulatedLoadProfile, setSimulatedLoadProfile] = useState(
    initialControls.simulatedLoadProfile
  );
  const [departureDelayHours, setDepartureDelayHours] = useState(
    initialControls.departureDelayHours
  );
  const [enabledOverrides, setEnabledOverrides] = useState(
    initialControls.enabledOverrides
  );
  const [overrideValues, setOverrideValues] = useState(initialControls.overrideValues);
  const [applyToAllCheckpoints, setApplyToAllCheckpoints] = useState(
    initialControls.applyToAllCheckpoints
  );
  const [affectedCheckpointIds, setAffectedCheckpointIds] = useState(
    initialControls.affectedCheckpointIds
  );

  const toggleOverride = useCallback((key) => {
    setEnabledOverrides((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const setOverrideValue = useCallback((key, val) => {
    setOverrideValues((prev) => ({ ...prev, [key]: val }));
  }, []);

  const toggleCheckpointId = useCallback((cpId) => {
    setAffectedCheckpointIds((prev) =>
      prev.includes(cpId) ? prev.filter((id) => id !== cpId) : [...prev, cpId]
    );
  }, []);

  const resetControls = useCallback((baselineLoad = 'STANDARD_TRUCK') => {
    const defaults = buildDefaultSimulationControls(baselineLoad);
    setSimulationName(defaults.simulationName);
    setSimulatedLoadProfile(defaults.simulatedLoadProfile);
    setDepartureDelayHours(defaults.departureDelayHours);
    setEnabledOverrides(defaults.enabledOverrides);
    setOverrideValues(defaults.overrideValues);
    setApplyToAllCheckpoints(defaults.applyToAllCheckpoints);
    setAffectedCheckpointIds(defaults.affectedCheckpointIds);
  }, []);

  const executeSimulation = useCallback(
    async ({
      simulationName: nameArg,
      routes,
      weatherByRoute,
      departureDatetime,
      baselineLoadProfile = 'STANDARD_TRUCK',
      simulatedLoadProfile: profileArg,
      departureDelayHours: delayArg = 0,
      enabledOverrides: enabledArg,
      overrideValues: valuesArg,
      applyToAllCheckpoints: scopeArg = true,
      affectedCheckpointIds: cpIdsArg = [],
      origin,
      destination,
      routeHistoryId,
    }) => {
      if (status === 'loading') {
        return null;
      }

      const activeEnabledOverrides = enabledArg ?? enabledOverrides;
      const activeOverrideValues = valuesArg ?? overrideValues;
      const activeApplyAll = scopeArg ?? applyToAllCheckpoints;
      const activeCheckpointIds = cpIdsArg ?? affectedCheckpointIds;
      const activeDelay = Number((delayArg ?? departureDelayHours) || 0);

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
        departureDelayHours: activeDelay,
        enabledOverrides: activeEnabledOverrides,
        overrideValues: activeOverrideValues,
        applyToAllCheckpoints: activeApplyAll,
        affectedCheckpointIds: activeCheckpointIds,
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
          activeEnabledOverrides,
          activeOverrideValues
        );

        const result = await runWhatIfSimulation({
          simulationName:
            (nameArg ?? simulationName)?.trim() || 'Custom What-If Simulation',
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
          loadProfile: profileArg || simulatedLoadProfile || baselineLoadProfile,
          departureDelayHours: activeDelay,
          weatherOverrides,
          affectedCheckpointIds: activeApplyAll ? [] : activeCheckpointIds,
          applyToAllCheckpoints: activeApplyAll,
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
    [
      status,
      simulationName,
      simulatedLoadProfile,
      departureDelayHours,
      enabledOverrides,
      overrideValues,
      applyToAllCheckpoints,
      affectedCheckpointIds,
    ]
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
    resetControls('STANDARD_TRUCK');
  }, [resetControls]);

  const hydrateSimulation = useCallback((savedSim = {}, baselineLoad = 'STANDARD_TRUCK') => {
    const defaults = buildDefaultSimulationControls(baselineLoad);
    const controls = savedSim?.controls || {};

    setSimulationName(controls.simulationName ?? defaults.simulationName);
    setSimulatedLoadProfile(controls.simulatedLoadProfile ?? defaults.simulatedLoadProfile);
    setDepartureDelayHours(controls.departureDelayHours ?? defaults.departureDelayHours);
    setEnabledOverrides(controls.enabledOverrides ?? defaults.enabledOverrides);
    setOverrideValues({
      ...defaults.overrideValues,
      ...(controls.overrideValues || {}),
    });
    setApplyToAllCheckpoints(
      controls.applyToAllCheckpoints ?? defaults.applyToAllCheckpoints
    );
    setAffectedCheckpointIds(
      Array.isArray(controls.affectedCheckpointIds)
        ? controls.affectedCheckpointIds
        : defaults.affectedCheckpointIds
    );

    if (savedSim?.data && typeof savedSim.data === 'object') {
      setData(savedSim.data);
      setStatus('loaded');
      setError(null);
      setValidationError(null);
      setSimulationViewActive(Boolean(savedSim.simulationViewActive));
    } else {
      setData(null);
      setStatus('idle');
      setError(null);
      setValidationError(null);
      setSimulationViewActive(false);
    }
  }, []);

  return {
    status,
    data,
    error,
    validationError,
    simulationViewActive,
    simulationName,
    setSimulationName,
    simulatedLoadProfile,
    setSimulatedLoadProfile,
    departureDelayHours,
    setDepartureDelayHours,
    enabledOverrides,
    toggleOverride,
    overrideValues,
    setOverrideValue,
    applyToAllCheckpoints,
    setApplyToAllCheckpoints,
    affectedCheckpointIds,
    toggleCheckpointId,
    resetControls,
    executeSimulation,
    enterSimulationView,
    exitSimulationView,
    resetSimulation,
    hydrateSimulation,
  };
}
