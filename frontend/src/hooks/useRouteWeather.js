import { useCallback, useState } from 'react';
import { fetchRouteWeatherCheckpoints } from '../services/api';

/**
 * Manages weather checkpoint retrieval state per route_id.
 */
export function useRouteWeather() {
  const [weatherByRoute, setWeatherByRoute] = useState({});
  const [selectedRouteId, setSelectedRouteId] = useState(null);

  const loadRouteWeather = async (route, departureDatetime) => {
    if (!route?.route_id) {
      return;
    }

    const routeId = route.route_id;
    setSelectedRouteId(routeId);

    if (!departureDatetime) {
      setWeatherByRoute((prev) => ({
        ...prev,
        [routeId]: {
          status: 'error',
          data: null,
          error:
            'A departure date & time is required to match hourly weather forecasts. Enter one above and generate routes again.',
        },
      }));
      return;
    }

    setWeatherByRoute((prev) => ({
      ...prev,
      [routeId]: {
        status: 'loading',
        data: prev[routeId]?.data || null,
        error: null,
      },
    }));

    try {
      const data = await fetchRouteWeatherCheckpoints({
        routeId,
        geometry: route.geometry,
        distanceMiles: route.distance_miles,
        durationSeconds: route.duration_seconds,
        departureDatetime,
      });

      setWeatherByRoute((prev) => ({
        ...prev,
        [routeId]: {
          status: 'loaded',
          data,
          error: null,
        },
      }));
    } catch (err) {
      setWeatherByRoute((prev) => ({
        ...prev,
        [routeId]: {
          status: 'error',
          data: null,
          error:
            err.message ||
            'Unable to load weather checkpoints from the backend weather service.',
        },
      }));
    }
  };

  const setRouteWeatherLoaded = (routeId, data) => {
    setWeatherByRoute((prev) => ({
      ...prev,
      [routeId]: { status: 'loaded', data, error: null },
    }));
  };

  const resetWeather = useCallback(() => {
    setWeatherByRoute({});
    setSelectedRouteId(null);
  }, []);

  const hydrateWeather = useCallback(({ weatherByRoute: nextWeather = {}, selectedRouteId: nextSelected = null } = {}) => {
    setWeatherByRoute(nextWeather && typeof nextWeather === 'object' ? nextWeather : {});
    setSelectedRouteId(nextSelected || null);
  }, []);

  return {
    weatherByRoute,
    selectedRouteId,
    setSelectedRouteId,
    loadRouteWeather,
    setRouteWeatherLoaded,
    resetWeather,
    hydrateWeather,
  };
}
