import ConnectionStatusCard from '../components/ConnectionStatusCard';
import RouteComparisonGrid from '../components/RouteComparisonGrid';
import RoutePlannerForm from '../components/RoutePlannerForm';
import { useRoutePlanner } from '../hooks/useRoutePlanner';
import { useRouteWeather } from '../hooks/useRouteWeather';
import { APP_INFO, PLATFORM_MODULES } from '../utils/constants';

export default function DashboardPage({ health }) {
  const planner = useRoutePlanner();
  const weather = useRouteWeather();

  const handleRouteSubmit = async (event) => {
    weather.resetWeather();
    await planner.submitRouteSearch(event);
  };

  const handleReset = () => {
    weather.resetWeather();
    planner.resetForm();
  };

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
          Platform Overview
        </p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Welcome to {APP_INFO.name}
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          WeatherRoute AI is an intelligent weather-aware truck routing and transportation
          safety platform. Generate alternative driving routes via Mapbox and inspect
          ETA-matched Open-Meteo hourly weather checkpoints along each corridor.
        </p>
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
        selectedRouteId={weather.selectedRouteId}
        onLoadWeather={weather.loadRouteWeather}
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
