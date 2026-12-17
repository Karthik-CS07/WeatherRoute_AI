import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';

import CheckpointDetailPanel from './CheckpointDetailPanel';
import DepartureAdvisorPanel from './DepartureAdvisorPanel';
import ForecastSlider from './ForecastSlider';
import ForecastSummaryPanel from './ForecastSummaryPanel';
import RecommendationPanel from './RecommendationPanel';
import RiskAssessmentPanel from './RiskAssessmentPanel';
import RiskHotspotPanel from './RiskHotspotPanel';
import RiskLegend from './RiskLegend';
import RouteCard from './RouteCard';
import WeatherCheckpointsPanel from './WeatherCheckpointsPanel';
import WhatIfSimulationPanel from './WhatIfSimulationPanel';

const RouteMap = lazy(() => import('./RouteMap'));
import {
  buildScenarioMapCheckpoints,
  getScenarioRouteResult,
  getSelectedScenario,
} from '../utils/departureUtils';
import {
  computeForecastSummary,
  extractForecastSliceAtHour,
} from '../utils/forecastUtils';
import { resolveActiveRouteIntelligence } from '../utils/intelligenceUtils';
import { buildMapCheckpoints } from '../utils/mapGeometry';
import {
  buildSimulationMapCheckpoints,
  getSimulatedRouteById,
} from '../utils/simulationUtils';

export default function RouteComparisonGrid({
  result,
  weatherByRoute,
  onWeatherLoaded,
  selectedRouteId,
  onSelectRoute,
  onLoadWeather,
  loadProfile,
  onLoadProfileChange,
  riskByRoute,
  onAssessRisk,
  recommendationState,
  onEvaluateRecommendations,
  forecastState,
  departureAdvisorState,
  onEvaluateDepartureTimes,
  simulationState,
  onRunSimulation,
  selectedCheckpointId: controlledCheckpointId,
  onSelectCheckpointId,
  selectedHotspotId: controlledHotspotId,
  onSelectHotspotId,
}) {
  const [localCheckpointId, setLocalCheckpointId] = useState(null);
  const [localHotspotId, setLocalHotspotId] = useState(null);

  const selectedCheckpointId =
    controlledCheckpointId !== undefined ? controlledCheckpointId : localCheckpointId;
  const setSelectedCheckpointId = onSelectCheckpointId || setLocalCheckpointId;

  const selectedHotspotId =
    controlledHotspotId !== undefined ? controlledHotspotId : localHotspotId;
  const setSelectedHotspotId = onSelectHotspotId || setLocalHotspotId;

  const prevSelectedRouteRef = useRef(null);
  const routes = useMemo(() => result?.routes || [], [result]);

  // Default to the primary route whenever a new set of routes is generated.
  useEffect(() => {
    if (routes.length > 0 && !routes.some((r) => r.route_id === selectedRouteId)) {
      onSelectRoute(routes[0].route_id);
    }
  }, [routes, selectedRouteId, onSelectRoute]);

  // Reset selected checkpoint & hotspot only when switching between already-selected routes.
  useEffect(() => {
    if (
      prevSelectedRouteRef.current !== null &&
      prevSelectedRouteRef.current !== selectedRouteId
    ) {
      setSelectedCheckpointId(null);
      setSelectedHotspotId(null);
    }
    prevSelectedRouteRef.current = selectedRouteId || null;
  }, [selectedRouteId, setSelectedCheckpointId, setSelectedHotspotId]);

  const {
    origin,
    destination,
    route_count: routeCount,
    metadata,
    departure_datetime: departureDatetime,
  } = result || {};

  const activeRouteId = selectedRouteId || routes[0]?.route_id || null;
  const selectedRoute = routes.find((r) => r.route_id === activeRouteId) || null;
  const selectedWeatherState = activeRouteId ? weatherByRoute?.[activeRouteId] : null;
  const selectedRiskState = activeRouteId ? riskByRoute?.[activeRouteId] : null;
  const recommendationData = recommendationState?.data || null;

  const forecastCacheKey = forecastState?.getCacheKey(activeRouteId, loadProfile);
  const activeForecastData = forecastCacheKey
    ? forecastState?.forecastCache?.[forecastCacheKey]
    : null;
  const isForecastLoading = forecastCacheKey
    ? Boolean(forecastState?.loadingByKey?.[forecastCacheKey])
    : false;
  const forecastError = forecastCacheKey
    ? forecastState?.errorByKey?.[forecastCacheKey]
    : null;

  const viewMode = forecastState?.viewMode || 'eta';
  const selectedHourOffset = forecastState?.selectedHourOffset ?? 0;
  const heatmapEnabled = forecastState?.heatmapEnabled ?? true;

  const exploratoryCheckpoints = useMemo(() => {
    if (!activeForecastData) {
      return [];
    }
    return extractForecastSliceAtHour(activeForecastData, selectedHourOffset);
  }, [activeForecastData, selectedHourOffset]);

  const selectedHourMeta = activeForecastData?.available_hours?.find(
    (item) => item.hour_offset === selectedHourOffset
  );

  const forecastSummary = useMemo(() => {
    if (!activeForecastData) {
      return null;
    }
    return computeForecastSummary(
      exploratoryCheckpoints,
      selectedHourOffset,
      selectedHourMeta?.forecast_time || null
    );
  }, [activeForecastData, exploratoryCheckpoints, selectedHourOffset, selectedHourMeta]);

  const etaMapCheckpoints = useMemo(
    () => buildMapCheckpoints(selectedWeatherState?.data, selectedRiskState?.data),
    [selectedWeatherState, selectedRiskState]
  );

  const selectedDepartureScenario = useMemo(
    () =>
      getSelectedScenario(
        departureAdvisorState?.data,
        departureAdvisorState?.selectedScenarioId
      ),
    [departureAdvisorState]
  );

  const scenarioRouteResult = useMemo(
    () => getScenarioRouteResult(selectedDepartureScenario, activeRouteId),
    [selectedDepartureScenario, activeRouteId]
  );

  const scenarioMapCheckpoints = useMemo(
    () => buildScenarioMapCheckpoints(scenarioRouteResult),
    [scenarioRouteResult]
  );

  const isScenarioMapMode = Boolean(
    departureAdvisorState?.scenarioViewActive && scenarioRouteResult
  );

  const simulationData = simulationState?.data || null;
  const simulatedActiveRoute = useMemo(
    () => getSimulatedRouteById(simulationData, activeRouteId),
    [simulationData, activeRouteId]
  );
  const simulationMapCheckpoints = useMemo(
    () => buildSimulationMapCheckpoints(simulatedActiveRoute),
    [simulatedActiveRoute]
  );
  const isSimulationMapMode = Boolean(
    simulationState?.simulationViewActive && simulatedActiveRoute
  );

  const activeMapViewMode = isSimulationMapMode
    ? 'simulation'
    : isScenarioMapMode
      ? 'scenario'
      : viewMode === 'exploratory' && activeForecastData
        ? 'exploratory'
        : 'eta';

  const activeMapCheckpoints =
    activeMapViewMode === 'simulation'
      ? simulationMapCheckpoints
      : activeMapViewMode === 'scenario'
        ? scenarioMapCheckpoints
        : activeMapViewMode === 'exploratory'
          ? exploratoryCheckpoints
          : etaMapCheckpoints;

  const selectedCheckpoint =
    activeMapCheckpoints.find((cp) => cp.checkpoint_id === selectedCheckpointId) || null;

  const activeIntelligence = useMemo(
    () =>
      resolveActiveRouteIntelligence({
        activeMapViewMode,
        activeRouteId,
        selectedWeatherState,
        selectedRiskState,
        recommendationData,
        activeForecastData,
        selectedHourOffset,
        scenarioRouteResult,
        simulatedActiveRoute,
        selectedDepartureScenario,
        simulationName: simulationData?.simulation_name,
      }),
    [
      activeMapViewMode,
      activeRouteId,
      selectedWeatherState,
      selectedRiskState,
      recommendationData,
      activeForecastData,
      selectedHourOffset,
      scenarioRouteResult,
      simulatedActiveRoute,
      selectedDepartureScenario,
      simulationData,
    ]
  );

  // Clear stale hotspot focus if active mode/hour/scenario changes its hotspot list.
  useEffect(() => {
    if (
      selectedHotspotId &&
      !activeIntelligence.hotspots.some((h) => h.hotspot_id === selectedHotspotId)
    ) {
      setSelectedHotspotId(null);
    }
  }, [activeIntelligence.hotspots, selectedHotspotId, setSelectedHotspotId]);

  const loadForecastForSelected = forecastState?.loadForecastWindow;

  // When user switches routes or loadProfile while exploring 0-48h forecasts, keep window synced.
  useEffect(() => {
    if (
      viewMode === 'exploratory' &&
      selectedRoute &&
      !activeForecastData &&
      !isForecastLoading &&
      !forecastError &&
      loadForecastForSelected
    ) {
      loadForecastForSelected({
        route: selectedRoute,
        existingWeatherData: selectedWeatherState?.data,
        departureDatetime,
        loadProfile,
        onWeatherLoaded,
        switchToExploratory: true,
      });
    }
  }, [
    viewMode,
    selectedRoute,
    activeForecastData,
    isForecastLoading,
    forecastError,
    loadForecastForSelected,
    selectedWeatherState,
    departureDatetime,
    loadProfile,
    onWeatherLoaded,
  ]);

  if (!result) {
    return null;
  }

  return (
    <section className="space-y-6" aria-label="Generated routes comparison">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Resolved Corridor ({routeCount} {routeCount === 1 ? 'Route' : 'Routes'} Found)
          </p>
          <p className="text-sm text-slate-700">
            <span className="font-semibold text-slate-900">{origin?.location_name}</span>
            <span className="mx-2 text-slate-400">→</span>
            <span className="font-semibold text-slate-900">{destination?.location_name}</span>
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            Origin ({origin?.latitude}, {origin?.longitude}) · Destination (
            {destination?.latitude}, {destination?.longitude})
          </p>
        </div>

        <span className="inline-flex w-fit items-center rounded border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          Interactive Corridor Map
        </span>
      </div>

      {metadata?.has_fewer_than_three_routes && metadata?.limitation_notice && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          {metadata.limitation_notice}
        </div>
      )}

      <ForecastSlider
        routeName={selectedRoute?.route_name || 'Route'}
        horizonHours={activeForecastData?.horizon_hours ?? 48}
        selectedHourOffset={selectedHourOffset}
        onHourChange={(hour) => {
          simulationState?.exitSimulationView();
          departureAdvisorState?.exitScenarioView();
          forecastState?.setSelectedHourOffset(hour);
        }}
        selectedForecastTime={selectedHourMeta?.forecast_time || null}
        isLoaded={Boolean(activeForecastData)}
        isLoading={isForecastLoading}
        error={forecastError}
        viewMode={
          isScenarioMapMode || isSimulationMapMode
            ? 'eta'
            : activeForecastData
              ? viewMode
              : 'eta'
        }
        onViewModeChange={(mode) => {
          simulationState?.exitSimulationView();
          departureAdvisorState?.exitScenarioView();
          forecastState?.setViewMode(mode);
        }}
        heatmapEnabled={heatmapEnabled}
        onToggleHeatmap={() => forecastState?.setHeatmapEnabled((v) => !v)}
        onLoadForecast={() => {
          simulationState?.exitSimulationView();
          departureAdvisorState?.exitScenarioView();
          if (selectedRoute) {
            forecastState?.loadForecastWindow({
              route: selectedRoute,
              existingWeatherData: selectedWeatherState?.data,
              departureDatetime,
              loadProfile,
              onWeatherLoaded,
              switchToExploratory: true,
            });
          }
        }}
        loadProfile={loadProfile}
      />

      {activeMapViewMode === 'exploratory' && (
        <ForecastSummaryPanel
          summary={forecastSummary}
          routeName={selectedRoute?.route_name || 'Route'}
          isLoaded={Boolean(activeForecastData)}
        />
      )}

      <section
        className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
        aria-label="Interactive route map and checkpoint inspector"
      >
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <Suspense
              fallback={
                <div className="flex h-[340px] items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-xs text-slate-600 sm:h-[440px]">
                  Loading interactive map...
                </div>
              }
            >
              <RouteMap
                routes={routes}
                origin={origin}
                destination={destination}
                selectedRouteId={activeRouteId}
                onSelectRoute={onSelectRoute}
                weatherByRoute={weatherByRoute}
                riskByRoute={riskByRoute}
                recommendationData={recommendationData}
                selectedCheckpointId={selectedCheckpointId}
                onSelectCheckpoint={(cp) => setSelectedCheckpointId(cp.checkpoint_id)}
                exploratoryCheckpoints={activeForecastData ? exploratoryCheckpoints : null}
                scenarioCheckpoints={isScenarioMapMode ? scenarioMapCheckpoints : null}
                simulationCheckpoints={isSimulationMapMode ? simulationMapCheckpoints : null}
                viewMode={activeMapViewMode}
                heatmapEnabled={heatmapEnabled}
                hotspots={activeIntelligence.hotspots}
                selectedHotspotId={selectedHotspotId}
                onSelectHotspot={setSelectedHotspotId}
              />
            </Suspense>
            <RiskLegend
              heatmapActive={
                (activeMapViewMode === 'exploratory' || activeMapViewMode === 'simulation') &&
                heatmapEnabled
              }
              hotspotsActive={activeIntelligence.hotspots.length > 0}
            />
          </div>

          <div className="lg:col-span-1">
            <CheckpointDetailPanel
              checkpoint={selectedCheckpoint}
              routeName={selectedRoute?.route_name || 'Route'}
              viewMode={activeMapViewMode}
              selectedHourOffset={selectedHourOffset}
              scenarioLabel={selectedDepartureScenario?.display_label || null}
              simulationName={simulationData?.simulation_name || null}
              hotspots={activeIntelligence.hotspots}
              onClose={selectedCheckpoint ? () => setSelectedCheckpointId(null) : null}
            />
          </div>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {routes.map((route, index) => {
          const routeWeather = weatherByRoute?.[route.route_id];
          const routeRisk = riskByRoute?.[route.route_id];
          const recInfo = recommendationData?.ranked_routes?.find(
            (r) => r.route_id === route.route_id
          );
          const routeConfidence =
            routeRisk?.data?.weather_confidence ||
            recInfo?.weather_confidence ||
            routeWeather?.data?.weather_confidence ||
            null;
          return (
            <RouteCard
              key={route.route_id}
              route={route}
              isPrimary={index === 0}
              isSelected={route.route_id === activeRouteId}
              onSelectRoute={() => onSelectRoute(route.route_id)}
              weatherStatus={routeWeather?.status || 'idle'}
              checkpointCount={routeWeather?.data?.checkpoint_count ?? 0}
              onLoadWeather={() => onLoadWeather(route, departureDatetime)}
              recommendationInfo={recInfo}
              confidenceInfo={routeConfidence}
            />
          );
        })}
      </div>

      <RiskHotspotPanel
        route={selectedRoute}
        intelligence={activeIntelligence}
        selectedHotspotId={selectedHotspotId}
        onSelectHotspot={setSelectedHotspotId}
      />

      <RecommendationPanel
        routes={routes}
        departureDatetime={departureDatetime}
        loadProfile={loadProfile}
        onLoadProfileChange={onLoadProfileChange}
        recommendationState={recommendationState}
        onEvaluate={onEvaluateRecommendations}
      />

      <DepartureAdvisorPanel
        routes={routes}
        departureDatetime={departureDatetime}
        loadProfile={loadProfile}
        advisorState={departureAdvisorState}
        activeRouteId={activeRouteId}
        onEvaluate={() => {
          simulationState?.exitSimulationView();
          onEvaluateDepartureTimes();
        }}
        onSelectScenario={(scenarioId) => {
          simulationState?.exitSimulationView();
          departureAdvisorState?.selectScenario(scenarioId);
        }}
        onExitScenarioView={() => {
          departureAdvisorState?.exitScenarioView();
          forecastState?.setViewMode('eta');
        }}
        onSelectRoute={onSelectRoute}
      />

      <WhatIfSimulationPanel
        routes={routes}
        weatherByRoute={weatherByRoute}
        activeRouteId={activeRouteId}
        departureDatetime={departureDatetime}
        baselineLoadProfile={loadProfile}
        simulationState={simulationState}
        onRunSimulation={(payload) => {
          departureAdvisorState?.exitScenarioView();
          forecastState?.setViewMode('eta');
          return onRunSimulation?.({
            ...payload,
            origin: origin?.location_name || '',
            destination: destination?.location_name || '',
            routeHistoryId: result?.route_history_id || null,
          });
        }}
        onEnterSimulationView={() => {
          departureAdvisorState?.exitScenarioView();
          forecastState?.setViewMode('eta');
          simulationState?.enterSimulationView();
        }}
        onExitSimulationView={() => {
          simulationState?.exitSimulationView();
          forecastState?.setViewMode('eta');
        }}
      />

      <RiskAssessmentPanel
        route={selectedRoute}
        weatherData={selectedWeatherState?.data}
        loadProfile={loadProfile}
        onLoadProfileChange={onLoadProfileChange}
        riskState={selectedRiskState}
        onAssessRisk={() =>
          selectedRoute &&
          selectedWeatherState?.data?.checkpoints &&
          onAssessRisk(selectedRoute.route_id, selectedWeatherState.data.checkpoints, null, {
            origin: origin?.location_name || '',
            destination: destination?.location_name || '',
            departureDatetime,
            routeHistoryId: result?.route_history_id || null,
            routeName: selectedRoute.route_name,
            distanceMiles: selectedRoute.distance_miles,
            durationMinutes: selectedRoute.duration_minutes,
          })
        }
      />

      <WeatherCheckpointsPanel
        route={selectedRoute}
        weatherState={selectedWeatherState}
        onRetry={() =>
          selectedRoute && onLoadWeather(selectedRoute, departureDatetime)
        }
      />
    </section>
  );
}
