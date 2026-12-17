import { useCallback, useRef, useState } from 'react';
import { evaluateDepartureAdvisor } from '../services/api';
import { DEFAULT_DEPARTURE_OFFSETS } from '../utils/departureUtils';

/**
 * Manages Smart Departure Time Advisor state separately from Phase 3-5 ETA
 * records and Phase 7 0-48h exploratory forecast windows.
 */
export function useDepartureAdvisor() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'loaded' | 'error'
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [selectedScenarioId, setSelectedScenarioId] = useState(null);
  const [scenarioViewActive, setScenarioViewActive] = useState(false);
  const requestIdRef = useRef(0);

  const evaluateDepartureTimes = useCallback(
    async ({
      routes,
      weatherByRoute,
      departureDatetime,
      loadProfile = 'STANDARD_TRUCK',
      scenarioOffsets = DEFAULT_DEPARTURE_OFFSETS,
    }) => {
      if (status === 'loading') {
        return null;
      }

      if (!Array.isArray(routes) || routes.length === 0) {
        setStatus('error');
        setError('Generate route alternatives before evaluating departure times.');
        return null;
      }

      if (!departureDatetime) {
        setStatus('error');
        setError(
          'A departure date & time is required to evaluate departure-time scenarios. Enter one above and regenerate routes.'
        );
        return null;
      }

      const checkpointsByRoute = {};
      for (const route of routes) {
        const cachedWeather = weatherByRoute?.[route.route_id]?.data;
        if (cachedWeather?.checkpoints?.length) {
          checkpointsByRoute[route.route_id] = cachedWeather.checkpoints;
        }
      }

      const requestId = ++requestIdRef.current;
      setStatus('loading');
      setError(null);

      try {
        const result = await evaluateDepartureAdvisor({
          routes: routes.map((r) => ({
            route_id: r.route_id,
            route_name: r.route_name,
            distance_miles: r.distance_miles,
            duration_seconds: r.duration_seconds,
            duration_minutes: r.duration_minutes,
            geometry: r.geometry,
          })),
          checkpointsByRoute:
            Object.keys(checkpointsByRoute).length > 0 ? checkpointsByRoute : null,
          departureDatetime,
          loadProfile,
          scenarioOffsets,
        });

        if (requestId !== requestIdRef.current) {
          return null;
        }

        setData(result);
        setStatus('loaded');
        const initialId =
          result.recommended_scenario_id ||
          result.scenarios?.[0]?.scenario_id ||
          null;
        setSelectedScenarioId(initialId);
        setScenarioViewActive(Boolean(initialId));
        return result;
      } catch (err) {
        if (requestId !== requestIdRef.current) {
          return null;
        }
        setData(null);
        setStatus('error');
        setError(
          err.message || 'Unable to evaluate departure time scenarios at this time.'
        );
        setScenarioViewActive(false);
        return null;
      }
    },
    [status]
  );

  const selectScenario = useCallback((scenarioId) => {
    setSelectedScenarioId(scenarioId);
    setScenarioViewActive(true);
  }, []);

  const exitScenarioView = useCallback(() => {
    setScenarioViewActive(false);
  }, []);

  const resetDepartureAdvisor = useCallback(() => {
    requestIdRef.current += 1;
    setStatus('idle');
    setData(null);
    setError(null);
    setSelectedScenarioId(null);
    setScenarioViewActive(false);
  }, []);

  const hydrateDepartureAdvisor = useCallback((savedAdvisor = {}) => {
    requestIdRef.current += 1;
    if (savedAdvisor?.data && typeof savedAdvisor.data === 'object') {
      setData(savedAdvisor.data);
      setStatus('loaded');
      setError(null);
      setSelectedScenarioId(savedAdvisor.selectedScenarioId || null);
      setScenarioViewActive(Boolean(savedAdvisor.scenarioViewActive));
    } else {
      setStatus('idle');
      setData(null);
      setError(null);
      setSelectedScenarioId(null);
      setScenarioViewActive(false);
    }
  }, []);

  return {
    status,
    data,
    error,
    selectedScenarioId,
    scenarioViewActive,
    evaluateDepartureTimes,
    selectScenario,
    exitScenarioView,
    resetDepartureAdvisor,
    hydrateDepartureAdvisor,
  };
}
