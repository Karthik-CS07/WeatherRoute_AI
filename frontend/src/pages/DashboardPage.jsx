import ConnectionStatusCard from '../components/ConnectionStatusCard';
import RouteComparisonGrid from '../components/RouteComparisonGrid';
import RoutePlannerForm from '../components/RoutePlannerForm';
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

  const handleRouteSubmit = async (event) => {
    weather.resetWeather();
    risk.resetRisk();
    recommendations.resetRecommendations();
    forecast.resetForecasts();
    departureAdvisor.resetDepartureAdvisor();
    simulation.resetSimulation();
    await planner.submitRouteSearch(event);
  };

  const handleReset = () => {
    weather.resetWeather();
    risk.resetRisk();
    recommendations.resetRecommendations();
    forecast.resetForecasts();
    departureAdvisor.resetDepartureAdvisor();
    simulation.resetSimulation();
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
    <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Platform Overview
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Welcome to {APP_INFO.name}
            {user?.username ? `, ${user.username}` : ''}
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
            WeatherRoute AI is an intelligent weather-aware truck routing and transportation
            safety platform. Generate alternative driving routes, retrieve ETA-matched
            Open-Meteo weather checkpoints, assess load-sensitive risks, and compare ranked
            route recommendations.
          </p>
        </div>

        {onNavigateHistory && (
          <button
            type="button"
            onClick={onNavigateHistory}
            className="inline-flex shrink-0 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/10 px-4 py-2.5 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20"
          >
            View Saved History
          </button>
        )}
      </section>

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
      />

      <ConnectionStatusCard
        status={health.status}
        message={health.message}
        error={health.error}
        lastChecked={health.lastChecked}
        onRefresh={health.refresh}
      />

      <section className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-white">
            Platform Architecture Modules
          </h3>
          <p className="text-sm text-slate-400">
            Backend Django applications supporting current and upcoming phases.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_MODULES.map((mod) => (
            <article
              key={mod.app}
              className="rounded-xl border border-slate-800 bg-slate-900/50 p-5"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-white">{mod.name}</h4>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                  {mod.app}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                {mod.description}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
