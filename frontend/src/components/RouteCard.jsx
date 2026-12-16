import { RECOMMENDATION_STATUS_STYLES } from '../utils/constants';
import { formatDuration, formatEstimatedArrival } from '../utils/formatters';
import WeatherConfidenceBadge from './WeatherConfidenceBadge';

export default function RouteCard({
  route,
  isPrimary,
  isSelected,
  onSelectRoute,
  weatherStatus,
  checkpointCount,
  onLoadWeather,
  recommendationInfo,
  confidenceInfo,
}) {
  const formattedEta = formatEstimatedArrival(route.estimated_arrival_time);
  const geometryPoints = route.geometry?.coordinates?.length ?? 0;
  const isLoadingWeather = weatherStatus === 'loading';
  const hasLoadedWeather = weatherStatus === 'loaded';
  const recStyle = recommendationInfo
    ? RECOMMENDATION_STATUS_STYLES[recommendationInfo.recommendation_status]
    : null;

  return (
    <article
      className={`flex flex-col justify-between rounded-xl border bg-slate-900/70 p-5 transition ${
        isSelected
          ? 'border-sky-500/70 ring-1 ring-sky-500/40'
          : 'border-slate-800 hover:border-slate-700'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-semibold text-white">{route.route_name}</h4>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  isPrimary
                    ? 'border border-sky-500/30 bg-sky-500/15 text-sky-300'
                    : 'border border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {isPrimary ? 'Primary' : 'Alternative'}
              </span>
              {recommendationInfo && recStyle && (
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${recStyle.badge}`}
                >
                  Rank #{recommendationInfo.rank} · {recStyle.label}
                </span>
              )}
              {confidenceInfo && (
                <WeatherConfidenceBadge
                  confidenceLevel={confidenceInfo.overall_confidence_level}
                  confidenceScore={confidenceInfo.overall_confidence_score}
                  compact
                />
              )}
            </div>
            <p className="mt-1 font-mono text-xs text-slate-400">ID: {route.route_id}</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-800/80 pt-4 text-xs">
          <div>
            <dt className="text-slate-400">Distance</dt>
            <dd className="mt-1 text-sm font-semibold text-white">
              {route.distance_miles} mi
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.distance_meters).toLocaleString()} m
            </dd>
          </div>

          <div>
            <dt className="text-slate-400">Estimated Duration</dt>
            <dd className="mt-1 text-sm font-semibold text-white">
              {formatDuration(route.duration_minutes)}
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.duration_seconds).toLocaleString()} s
            </dd>
          </div>

          <div className="col-span-2">
            <dt className="text-slate-400">Preliminary ETA</dt>
            <dd className="mt-1 text-sm font-medium text-slate-100">
              {formattedEta || 'Not calculated (no departure time supplied)'}
            </dd>
            {route.estimated_arrival_time && (
              <dd className="mt-0.5 font-mono text-[11px] text-slate-500">
                {route.estimated_arrival_time}
              </dd>
            )}
          </div>
        </dl>
      </div>

      <div className="mt-4 space-y-2.5 border-t border-slate-800/80 pt-3">
        <p className="text-[11px] text-slate-500">
          GeoJSON LineString: {geometryPoints.toLocaleString()} coordinates
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={onSelectRoute}
            aria-pressed={isSelected}
            className={`inline-flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold transition ${
              isSelected
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600 hover:bg-slate-700'
            }`}
          >
            {isSelected ? 'Selected on Map' : 'Show on Map'}
          </button>

          <button
            type="button"
            onClick={onLoadWeather}
            disabled={isLoadingWeather}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoadingWeather && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-sky-300 border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {isLoadingWeather
                ? 'Loading...'
                : hasLoadedWeather
                  ? `Refresh (${checkpointCount})`
                  : 'Load Weather'}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
}
