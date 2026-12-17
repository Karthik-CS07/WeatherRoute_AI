import { useCallback, useRef, useState } from 'react';
import {
  fetchRouteForecastWindow,
  fetchRouteWeatherCheckpoints,
} from '../services/api';
import { clampHourOffset, getNowIsoWithLocalOffset } from '../utils/forecastUtils';

/**
 * Manages cached 0-48h route forecast windows, slider hour state, heatmap toggle,
 * and ETA-vs-Exploratory view mode without overwriting original Phase 3-5 records.
 */
export function useRouteForecastWindow() {
  const [forecastCache, setForecastCache] = useState({});
  const [loadingByKey, setLoadingByKey] = useState({});
  const [errorByKey, setErrorByKey] = useState({});
  const [selectedHourOffset, setSelectedHourOffset] = useState(0);
  const [viewMode, setViewMode] = useState('eta'); // 'eta' | 'exploratory'
  const [heatmapEnabled, setHeatmapEnabled] = useState(true);
  const activeRouteRef = useRef(null);

  const getCacheKey = (routeId, loadProfile) =>
    `${routeId || 'none'}:${loadProfile || 'STANDARD_TRUCK'}`;

  const loadForecastWindow = useCallback(
    async ({
      route,
      existingWeatherData,
      departureDatetime,
      loadProfile = 'STANDARD_TRUCK',
      onWeatherLoaded,
      switchToExploratory = true,
    }) => {
      if (!route?.route_id) {
        return null;
      }

      const routeId = route.route_id;
      const cacheKey = getCacheKey(routeId, loadProfile);
      activeRouteRef.current = routeId;

      if (forecastCache[cacheKey]) {
        if (switchToExploratory) {
          setViewMode('exploratory');
        }
        return forecastCache[cacheKey];
      }

      let checkpoints = existingWeatherData?.checkpoints || null;
      if (!checkpoints || checkpoints.length === 0) {
        const refTime = departureDatetime || getNowIsoWithLocalOffset();
        setLoadingByKey((prev) => ({ ...prev, [cacheKey]: true }));
        setErrorByKey((prev) => ({ ...prev, [cacheKey]: null }));

        try {
          const weatherData = await fetchRouteWeatherCheckpoints({
            routeId,
            geometry: route.geometry,
            distanceMiles: route.distance_miles,
            durationSeconds: route.duration_seconds,
            departureDatetime: refTime,
          });
          checkpoints = weatherData.checkpoints;
          if (departureDatetime && onWeatherLoaded) {
            onWeatherLoaded(routeId, weatherData);
          }
        } catch (err) {
          setLoadingByKey((prev) => ({ ...prev, [cacheKey]: false }));
          setErrorByKey((prev) => ({
            ...prev,
            [cacheKey]: err.message || 'Unable to generate checkpoints for 0-48h forecast.',
          }));
          return null;
        }
      }

      setLoadingByKey((prev) => ({ ...prev, [cacheKey]: true }));
      setErrorByKey((prev) => ({ ...prev, [cacheKey]: null }));

      try {
        const data = await fetchRouteForecastWindow({
          routeId,
          checkpoints,
          horizonHours: 48,
          referenceDatetime: getNowIsoWithLocalOffset(),
          loadProfile,
        });

        setForecastCache((prev) => ({ ...prev, [cacheKey]: data }));
        setLoadingByKey((prev) => ({ ...prev, [cacheKey]: false }));
        if (activeRouteRef.current === routeId && switchToExploratory) {
          setViewMode('exploratory');
          setSelectedHourOffset((prevHour) =>
            clampHourOffset(prevHour, data.horizon_hours ?? 48)
          );
        }
        return data;
      } catch (err) {
        setLoadingByKey((prev) => ({ ...prev, [cacheKey]: false }));
        setErrorByKey((prev) => ({
          ...prev,
          [cacheKey]:
            err.message || 'Unable to retrieve 0-48 hour Open-Meteo forecast window.',
        }));
        return null;
      }
    },
    [forecastCache]
  );

  const resetForecasts = useCallback(() => {
    setForecastCache({});
    setLoadingByKey({});
    setErrorByKey({});
    setSelectedHourOffset(0);
    setViewMode('eta');
    setHeatmapEnabled(true);
    activeRouteRef.current = null;
  }, []);

  const hydrateForecast = useCallback((savedForecast = {}) => {
    const cache =
      savedForecast?.forecastCache && typeof savedForecast.forecastCache === 'object'
        ? savedForecast.forecastCache
        : {};
    setForecastCache(cache);
    setLoadingByKey({});
    setErrorByKey({});
    setSelectedHourOffset(
      typeof savedForecast?.selectedHourOffset === 'number'
        ? clampHourOffset(savedForecast.selectedHourOffset, 48)
        : 0
    );
    setViewMode(savedForecast?.viewMode === 'exploratory' ? 'exploratory' : 'eta');
    setHeatmapEnabled(savedForecast?.heatmapEnabled ?? true);
  }, []);

  return {
    forecastCache,
    loadingByKey,
    errorByKey,
    getCacheKey,
    selectedHourOffset,
    setSelectedHourOffset,
    viewMode,
    setViewMode,
    heatmapEnabled,
    setHeatmapEnabled,
    loadForecastWindow,
    resetForecasts,
    hydrateForecast,
  };
}
