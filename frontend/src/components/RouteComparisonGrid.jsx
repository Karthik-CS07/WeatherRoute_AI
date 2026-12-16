import RouteCard from './RouteCard';
import WeatherCheckpointsPanel from './WeatherCheckpointsPanel';

export default function RouteComparisonGrid({
  result,
  weatherByRoute,
  selectedRouteId,
  onLoadWeather,
}) {
  if (!result) {
    return null;
  }

  const {
    origin,
    destination,
    route_count: routeCount,
    routes = [],
    metadata,
    departure_datetime: departureDatetime,
  } = result;

  const selectedRoute = routes.find((r) => r.route_id === selectedRouteId) || null;
  const selectedWeatherState = selectedRouteId ? weatherByRoute?.[selectedRouteId] : null;

  return (
    <section className="space-y-5" aria-label="Generated routes comparison">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 text-xs">
          <p className="font-semibold uppercase tracking-wider text-sky-400">
            Resolved Corridor ({routeCount} {routeCount === 1 ? 'Route' : 'Routes'} Found)
          </p>
          <p className="text-sm text-slate-200">
            <span className="font-medium text-white">{origin?.location_name}</span>
            <span className="mx-2 text-slate-500">→</span>
            <span className="font-medium text-white">{destination?.location_name}</span>
          </p>
          <p className="font-mono text-[11px] text-slate-400">
            Origin ({origin?.latitude}, {origin?.longitude}) · Destination (
            {destination?.latitude}, {destination?.longitude})
          </p>
        </div>

        <span className="inline-flex w-fit items-center rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-300">
          Map visualization scheduled for Phase 6
        </span>
      </div>

      {metadata?.has_fewer_than_three_routes && metadata?.limitation_notice && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
        >
          {metadata.limitation_notice}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {routes.map((route, index) => {
          const routeWeather = weatherByRoute?.[route.route_id];
          return (
            <RouteCard
              key={route.route_id}
              route={route}
              isPrimary={index === 0}
              isSelected={route.route_id === selectedRouteId}
              weatherStatus={routeWeather?.status || 'idle'}
              checkpointCount={routeWeather?.data?.checkpoint_count ?? 0}
              onLoadWeather={() => onLoadWeather(route, departureDatetime)}
            />
          );
        })}
      </div>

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
