import { formatEstimatedArrival } from '../utils/formatters';

function formatMetric(value, unit) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'N/A';
  }
  return `${value} ${unit}`;
}

function CheckpointCard({ checkpoint }) {
  const { weather } = checkpoint;
  const formattedEta = formatEstimatedArrival(checkpoint.estimated_arrival_time);
  const formattedForecastTime = weather?.forecast_time
    ? formatEstimatedArrival(weather.forecast_time)
    : null;

  const isAvailable = Boolean(weather?.available);
  const isPartial = Boolean(isAvailable && weather?.partial_data);

  return (
    <article className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-blue-200 bg-blue-50 px-1.5 font-mono text-xs font-semibold tabular-nums text-blue-800">
              #{checkpoint.checkpoint_order}
            </span>
            <h4 className="text-sm font-semibold text-slate-900">
              {checkpoint.distance_from_origin_miles} mi from origin
            </h4>
          </div>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            Lat {checkpoint.latitude}, Lon {checkpoint.longitude}
          </p>
        </div>

        {!isAvailable ? (
          <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
            Forecast Unavailable
          </span>
        ) : isPartial ? (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
            Partial Weather Data
          </span>
        ) : (
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
            {weather.weather_description || 'Forecast Loaded'}
          </span>
        )}
      </div>

      <div className="mt-3 space-y-1 text-xs">
        <p className="text-slate-600">
          <span className="font-medium text-slate-700">Est. Arrival:</span>{' '}
          <span className="font-semibold text-slate-900">{formattedEta}</span>
        </p>
        {isAvailable && formattedForecastTime && (
          <p className="text-[11px] text-slate-600">
            Matched Forecast: <span className="font-medium text-slate-800">{formattedForecastTime}</span>
            {weather.match_offset_minutes !== null && (
              <span> ({weather.match_offset_minutes} min offset)</span>
            )}
          </p>
        )}
      </div>

      {!isAvailable ? (
        <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {weather?.unavailable_reason ||
            'Weather forecast is unavailable for this checkpoint arrival time.'}
        </div>
      ) : (
        <>
          {isPartial && weather.missing_fields?.length > 0 && (
            <div className="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              Missing forecast fields: {weather.missing_fields.join(', ')}
            </div>
          )}

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-slate-200 pt-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-slate-500">Temperature</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.temperature_c, '°C')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Humidity</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.humidity_percent, '%')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Wind Speed</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.wind_speed_kmh, 'km/h')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Wind Gusts</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.wind_gusts_kmh, 'km/h')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Precipitation</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.precipitation_mm, 'mm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Rain</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.rain_mm, 'mm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Snowfall</dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatMetric(weather.snowfall_cm, 'cm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Condition</dt>
              <dd className="font-semibold text-slate-900">
                {weather.weather_description || 'N/A'}
              </dd>
            </div>
          </dl>
        </>
      )}
    </article>
  );
}

export default function WeatherCheckpointsPanel({ route, weatherState, onRetry }) {
  if (!route || !weatherState || weatherState.status === 'idle') {
    return null;
  }

  const { status, data, error } = weatherState;
  const summary = data?.summary;

  return (
    <section
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="Route weather checkpoints"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Open-Meteo Hourly Forecast Checkpoints
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            {route.route_name} ({route.route_id})
          </h3>
        </div>

        {status === 'loaded' && data && (
          <div className="flex flex-wrap gap-2 text-xs tabular-nums">
            <span className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700">
              {data.checkpoint_count} Checkpoints · {data.spacing_miles} mi spacing
            </span>
            {summary?.available_count > 0 && (
              <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                {summary.available_count} Available
              </span>
            )}
            {summary?.partial_count > 0 && (
              <span className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                {summary.partial_count} Partial
              </span>
            )}
            {summary?.unavailable_count > 0 && (
              <span className="rounded border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-800">
                {summary.unavailable_count} Unavailable
              </span>
            )}
          </div>
        )}
      </div>

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent"
            aria-hidden="true"
          />
          <span>
            Generating route checkpoints and retrieving Open-Meteo hourly forecasts...
          </span>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Weather retrieval failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 transition-colors hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data?.checkpoints && (
        <div className="grid gap-3 md:grid-cols-2">
          {data.checkpoints.map((checkpoint) => (
            <CheckpointCard key={checkpoint.checkpoint_id} checkpoint={checkpoint} />
          ))}
        </div>
      )}
    </section>
  );
}
