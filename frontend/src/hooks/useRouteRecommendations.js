import { useCallback, useRef, useState } from 'react';
import {
  assessRouteRisk,
  evaluateRouteRecommendations,
  fetchRouteWeatherCheckpoints,
} from '../services/api';

/**
 * Orchestrates weather/risk preparation across all route alternatives (reusing any
 * already-loaded route data) and calls POST /api/recommendations/evaluate/.
 */
export function useRouteRecommendations() {
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'loaded' | 'error'
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const requestIdRef = useRef(0);

  const evaluateRecommendations = async ({
    routes,
    departureDatetime,
    loadProfile,
    weatherByRoute,
    riskByRoute,
    onWeatherLoaded,
    onRiskLoaded,
    origin,
    destination,
    routeHistoryId,
  }) => {
    if (status === 'loading') {
      return;
    }

    if (!Array.isArray(routes) || routes.length === 0) {
      setStatus('error');
      setError('No routes are available to evaluate.');
      return;
    }

    const needsWeatherFetch = routes.some(
      (r) => weatherByRoute?.[r.route_id]?.status !== 'loaded'
    );
    if (needsWeatherFetch && !departureDatetime) {
      setStatus('error');
      setError(
        'A departure date & time is required to evaluate weather-aware route recommendations. Enter one above and regenerate routes.'
      );
      return;
    }

    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setError(null);

    try {
      const preparedRoutes = [];

      for (const route of routes) {
        if (requestId !== requestIdRef.current) {
          return;
        }
        const routeId = route.route_id;
        let weatherData =
          weatherByRoute?.[routeId]?.status === 'loaded'
            ? weatherByRoute[routeId].data
            : null;

        if (!weatherData) {
          weatherData = await fetchRouteWeatherCheckpoints({
            routeId,
            geometry: route.geometry,
            distanceMiles: route.distance_miles,
            durationSeconds: route.duration_seconds,
            departureDatetime,
          });
          if (requestId !== requestIdRef.current) {
            return;
          }
          onWeatherLoaded?.(routeId, weatherData);
        }

        const existingRisk = riskByRoute?.[routeId];
        let riskData =
          existingRisk?.status === 'loaded' && existingRisk?.profileUsed === loadProfile
            ? existingRisk.data
            : null;

        if (!riskData) {
          riskData = await assessRouteRisk({
            routeId,
            checkpoints: weatherData.checkpoints,
            loadProfile,
          });
          if (requestId !== requestIdRef.current) {
            return;
          }
          onRiskLoaded?.(routeId, riskData, loadProfile);
        }

        preparedRoutes.push({
          route_id: route.route_id,
          route_name: route.route_name,
          distance_miles: route.distance_miles,
          duration_minutes: route.duration_minutes,
          geometry: route.geometry,
          route_summary: riskData.route_summary,
          checkpoints: riskData.checkpoints,
        });
      }

      const evaluation = await evaluateRouteRecommendations({
        routes: preparedRoutes,
        loadProfile,
        origin,
        destination,
        departureDatetime,
        routeHistoryId,
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      setData(evaluation);
      setStatus('loaded');
    } catch (err) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      setData(null);
      setStatus('error');
      setError(
        err.message || 'Unable to evaluate route recommendations at this time.'
      );
    }
  };

  const resetRecommendations = useCallback(() => {
    requestIdRef.current += 1;
    setStatus('idle');
    setData(null);
    setError(null);
  }, []);

  const hydrateRecommendations = useCallback((savedData = null) => {
    requestIdRef.current += 1;
    if (savedData && typeof savedData === 'object') {
      setData(savedData);
      setStatus('loaded');
      setError(null);
    } else {
      setData(null);
      setStatus('idle');
      setError(null);
    }
  }, []);

  return {
    status,
    data,
    error,
    evaluateRecommendations,
    resetRecommendations,
    hydrateRecommendations,
  };
}
