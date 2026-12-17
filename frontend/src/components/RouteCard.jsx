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
      className={`flex flex-col justify-between rounded-lg border bg-white p-5 shadow-xs transition ${
        isSelected
          ? 'border-blue-600 ring-1 ring-blue-600'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="text-base font-semibold text-slate-900">{route.route_name}</h4>
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-medium ${
                  isPrimary
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                {isPrimary ? 'Primary' : 'Alternative'}
              </span>
              {recommendationInfo && recStyle && (
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${recStyle.badge}`}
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
            <p className="mt-1 font-mono text-[11px] text-slate-500">ID: {route.route_id}</p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
          <div>
            <dt className="text-slate-500">Distance</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {route.distance_miles} mi
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.distance_meters).toLocaleString()} m
            </dd>
          </div>

          <div>
            <dt className="text-slate-500">Estimated Duration</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {formatDuration(route.duration_minutes)}
            </dd>
            <dd className="text-[11px] text-slate-500">
              {Math.round(route.duration_seconds).toLocaleString()} s
            </dd>
          </div>

          <div className="col-span-2">
            <dt className="text-slate-500">Preliminary ETA</dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900">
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

      <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3">
        <p className="text-[11px] text-slate-500">
          GeoJSON LineString: {geometryPoints.toLocaleString()} coordinates
        </p>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={onSelectRoute}
            aria-pressed={isSelected}
            className={`inline-flex items-center justify-center rounded-md border px-3 py-2 text-xs font-medium transition ${
              isSelected
                ? 'border-blue-700 bg-blue-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isSelected ? 'Selected on Map' : 'Show on Map'}
          </button>

          <button
            type="button"
            onClick={onLoadWeather}
            disabled={isLoadingWeather}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoadingWeather && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-700 border-t-transparent"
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
