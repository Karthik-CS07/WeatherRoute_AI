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
    <article className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-sky-500/15 px-1.5 font-mono text-xs font-semibold text-sky-300">
              #{checkpoint.checkpoint_order}
            </span>
            <h4 className="text-sm font-semibold text-white">
              {checkpoint.distance_from_origin_miles} mi from origin
            </h4>
          </div>
          <p className="mt-1 font-mono text-[11px] text-slate-400">
            Lat {checkpoint.latitude}, Lon {checkpoint.longitude}
          </p>
        </div>

        {!isAvailable ? (
          <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-medium text-rose-300">
            Forecast Unavailable
          </span>
        ) : isPartial ? (
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            Partial Weather Data
          </span>
        ) : (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
            {weather.weather_description || 'Forecast Loaded'}
          </span>
        )}
      </div>

      <div className="mt-3 space-y-1 text-xs">
        <p className="text-slate-300">
          <span className="text-slate-400">Est. Arrival:</span>{' '}
          <span className="font-medium text-white">{formattedEta}</span>
        </p>
        {isAvailable && formattedForecastTime && (
          <p className="text-[11px] text-slate-400">
            Matched Forecast: <span className="text-slate-200">{formattedForecastTime}</span>
            {weather.match_offset_minutes !== null && (
              <span> ({weather.match_offset_minutes} min offset)</span>
            )}
          </p>
        )}
      </div>

      {!isAvailable ? (
        <div className="mt-3 rounded-lg border border-rose-500/20 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {weather?.unavailable_reason ||
            'Weather forecast is unavailable for this checkpoint arrival time.'}
        </div>
      ) : (
        <>
          {isPartial && weather.missing_fields?.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
              Missing forecast fields: {weather.missing_fields.join(', ')}
            </div>
          )}

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-slate-400">Temperature</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.temperature_c, '°C')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Humidity</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.humidity_percent, '%')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Wind Speed</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.wind_speed_kmh, 'km/h')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Wind Gusts</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.wind_gusts_kmh, 'km/h')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Precipitation</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.precipitation_mm, 'mm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Rain</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.rain_mm, 'mm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Snowfall</dt>
              <dd className="font-semibold text-white">
                {formatMetric(weather.snowfall_cm, 'cm')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Condition</dt>
              <dd className="font-semibold text-white">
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
      className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6"
      aria-label="Route weather checkpoints"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Open-Meteo Hourly Forecast Checkpoints
          </p>
          <h3 className="mt-1 text-lg font-semibold text-white">
            {route.route_name} ({route.route_id})
          </h3>
        </div>

        {status === 'loaded' && data && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-slate-200">
              {data.checkpoint_count} Checkpoints · {data.spacing_miles} mi spacing
            </span>
            {summary?.available_count > 0 && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-emerald-300">
                {summary.available_count} Available
              </span>
            )}
            {summary?.partial_count > 0 && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-amber-300">
                {summary.partial_count} Partial
              </span>
            )}
            {summary?.unavailable_count > 0 && (
              <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-rose-300">
                {summary.unavailable_count} Unavailable
              </span>
            )}
          </div>
        )}
      </div>

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-sm text-slate-300"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent"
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
          className="flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Weather retrieval failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-1.5 font-medium text-rose-100 transition hover:bg-rose-900/60"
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
