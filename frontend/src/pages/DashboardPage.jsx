import { useCallback, useMemo, useState } from 'react';

import ConnectionStatusCard from '../components/ConnectionStatusCard';
import RouteComparisonGrid from '../components/RouteComparisonGrid';
import RoutePlannerForm from '../components/RoutePlannerForm';
import WorkspaceStatusBar from '../components/WorkspaceStatusBar';
import { useActiveWorkspace } from '../hooks/useActiveWorkspace';
import { useDepartureAdvisor } from '../hooks/useDepartureAdvisor';
import { useRouteForecastWindow } from '../hooks/useRouteForecastWindow';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { useRouteRecommendations } from '../hooks/useRouteRecommendations';
import { useRouteRisk } from '../hooks/useRouteRisk';
import { useRouteWeather } from '../hooks/useRouteWeather';
import { useWhatIfSimulation } from '../hooks/useWhatIfSimulation';
import { APP_INFO, PLATFORM_MODULES } from '../utils/constants';

export default function DashboardPage({ health, user, onNavigateHistory }) {
  const planner = useRoutePlanner();
  const weather = useRouteWeather();
  const risk = useRouteRisk();
  const recommendations = useRouteRecommendations();
  const forecast = useRouteForecastWindow();
  const departureAdvisor = useDepartureAdvisor();
  const simulation = useWhatIfSimulation();

  const [selectedCheckpointId, setSelectedCheckpointId] = useState(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState(null);

  const handleHydrateUiSelections = useCallback((selections = {}) => {
    setSelectedCheckpointId(selections?.selectedCheckpointId || null);
    setSelectedHotspotId(selections?.selectedHotspotId || null);
  }, []);

  const uiSelections = useMemo(
    () => ({
      selectedCheckpointId,
      selectedHotspotId,
    }),
    [selectedCheckpointId, selectedHotspotId]
  );

  const workspace = useActiveWorkspace({
    user,
    healthStatus: health?.status,
    planner,
    weather,
    risk,
    recommendations,
    forecast,
    departureAdvisor,
    simulation,
    uiSelections,
    onHydrateUiSelections: handleHydrateUiSelections,
  });

  const handleRouteSubmit = async (event) => {
    weather.resetWeather();
    risk.resetRisk();
    recommendations.resetRecommendations();
    forecast.resetForecasts();
    departureAdvisor.resetDepartureAdvisor();
    simulation.resetSimulation();
    setSelectedCheckpointId(null);
    setSelectedHotspotId(null);
    await planner.submitRouteSearch(event);
  };

  const handleReset = () => {
    weather.resetWeather();
    risk.resetRisk();
    recommendations.resetRecommendations();
    forecast.resetForecasts();
    departureAdvisor.resetDepartureAdvisor();
    simulation.resetSimulation();
    setSelectedCheckpointId(null);
    setSelectedHotspotId(null);
    planner.resetForm();
  };

  const handleEvaluateDepartureTimes = () => {
    if (!planner.result?.routes) {
      return;
    }
    departureAdvisor.evaluateDepartureTimes({
      routes: planner.result.routes,
      weatherByRoute: weather.weatherByRoute,
      departureDatetime: planner.result.departure_datetime,
      loadProfile: risk.loadProfile,
    });
  };

  const handleEvaluateRecommendations = () => {
    if (!planner.result?.routes) {
      return;
    }
    recommendations.evaluateRecommendations({
      routes: planner.result.routes,
      departureDatetime: planner.result.departure_datetime,
      loadProfile: risk.loadProfile,
      weatherByRoute: weather.weatherByRoute,
      riskByRoute: risk.riskByRoute,
      onWeatherLoaded: weather.setRouteWeatherLoaded,
      onRiskLoaded: risk.setRouteRiskLoaded,
      origin: planner.result.origin?.location_name || '',
      destination: planner.result.destination?.location_name || '',
      routeHistoryId: planner.result.route_history_id || null,
    });
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Operations Overview
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            {APP_INFO.name}
            {user?.username ? ` · ${user.username}` : ''}
          </h2>
          <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
            Evaluate driving route alternatives, ETA-matched Open-Meteo forecasts,
            load-sensitive weather risks, departure timing scenarios, and isolated What-If
            simulations.
          </p>
        </div>

        {onNavigateHistory && (
          <button
            type="button"
            onClick={onNavigateHistory}
            className="inline-flex shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            View Saved History
          </button>
        )}
      </section>

      <WorkspaceStatusBar workspace={workspace} />

      <RoutePlannerForm
        origin={planner.origin}
        onOriginChange={planner.setOrigin}
        destination={planner.destination}
        onDestinationChange={planner.setDestination}
        departureInput={planner.departureInput}
        onDepartureChange={planner.setDepartureInput}
        validationError={planner.validationError}
        apiError={planner.apiError}
        isLoading={planner.isLoading}
        onSubmit={handleRouteSubmit}
        onReset={handleReset}
      />

      <RouteComparisonGrid
        result={planner.result}
        weatherByRoute={weather.weatherByRoute}
        onWeatherLoaded={weather.setRouteWeatherLoaded}
        selectedRouteId={weather.selectedRouteId}
        onSelectRoute={weather.setSelectedRouteId}
        onLoadWeather={weather.loadRouteWeather}
        loadProfile={risk.loadProfile}
        onLoadProfileChange={risk.setLoadProfile}
        riskByRoute={risk.riskByRoute}
        onAssessRisk={risk.runRiskAssessment}
        recommendationState={{
          status: recommendations.status,
          data: recommendations.data,
          error: recommendations.error,
        }}
        onEvaluateRecommendations={handleEvaluateRecommendations}
        forecastState={forecast}
        departureAdvisorState={departureAdvisor}
        onEvaluateDepartureTimes={handleEvaluateDepartureTimes}
        simulationState={simulation}
        onRunSimulation={simulation.executeSimulation}
        selectedCheckpointId={selectedCheckpointId}
        onSelectCheckpointId={setSelectedCheckpointId}
        selectedHotspotId={selectedHotspotId}
        onSelectHotspotId={setSelectedHotspotId}
      />

      <ConnectionStatusCard
        status={health.status}
        message={health.message}
        error={health.error}
        lastChecked={health.lastChecked}
        onRefresh={health.refresh}
      />

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xs">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Platform Architecture Modules
          </h3>
          <p className="text-xs text-slate-600">
            Active Django backend services powering route intelligence and user history.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_MODULES.map((mod) => (
            <article
              key={mod.app}
              className="rounded-md border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900">{mod.name}</h4>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600">
                  {mod.app}
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {mod.description}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
