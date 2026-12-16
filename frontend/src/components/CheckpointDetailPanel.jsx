import { RISK_LEVEL_STYLES } from '../utils/constants';
import { formatEstimatedArrival } from '../utils/formatters';
import { findHotspotForCheckpoint } from '../utils/intelligenceUtils';
import WeatherConfidenceBadge from './WeatherConfidenceBadge';

function formatValue(val, unit) {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return 'Unavailable';
  }
  return `${val} ${unit}`;
}

export default function CheckpointDetailPanel({
  checkpoint,
  routeName,
  viewMode = 'eta',
  selectedHourOffset = 0,
  scenarioLabel = null,
  simulationName = null,
  hotspots = [],
  onClose,
}) {
  if (!checkpoint) {
    return (
      <aside
        className="flex h-full flex-col justify-center rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-center text-xs text-slate-400"
        aria-label="Checkpoint detail panel"
      >
        <p className="font-semibold text-slate-200">Checkpoint Inspector</p>
        <p className="mt-1.5 leading-relaxed">
          Load weather checkpoints, the 0–48h forecast window, or departure scenarios, then
          click any checkpoint marker on the map to inspect its forecast and risk breakdown.
        </p>
      </aside>
    );
  }

  const weather = checkpoint.weather || {};
  const risk = checkpoint.risk_assessment;
  const dataConfidence = checkpoint.data_confidence || null;
  const parentHotspot = findHotspotForCheckpoint(hotspots, checkpoint.checkpoint_id);
  const riskLevel = risk?.risk_level || 'UNKNOWN';
  const riskStyle = RISK_LEVEL_STYLES[riskLevel] || RISK_LEVEL_STYLES.UNKNOWN;
  const isWeatherAvailable = Boolean(weather.available);
  const isExploratory = viewMode === 'exploratory';
  const isScenario = viewMode === 'scenario';
  const isSimulation = viewMode === 'simulation';
  const displayedForecastTime =
    checkpoint.forecast_time || weather.forecast_time || null;

  return (
    <aside
      className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/75 p-5 text-xs"
      aria-label="Selected checkpoint details"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <p className="font-semibold uppercase tracking-wider text-sky-400">
            {routeName} · Checkpoint #{checkpoint.checkpoint_order}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-400">
            Lat {checkpoint.latitude}, Lon {checkpoint.longitude}
          </p>
          <p className="mt-0.5 text-slate-300">
            {checkpoint.distance_from_origin_miles} mi from origin
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${riskStyle.badge}`}
          >
            {riskLevel}
            {risk?.overall_risk_score !== null && risk?.overall_risk_score !== undefined
              ? ` (${risk.overall_risk_score}/100)`
              : ''}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close checkpoint details"
              className="rounded border border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-400 hover:text-white"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div>
          <span
            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
              isSimulation
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : isScenario
                  ? 'border-violet-500/40 bg-violet-500/15 text-violet-300'
                  : isExploratory
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {isSimulation
              ? `SIMULATED (${simulationName || 'What-If Scenario'})`
              : isScenario
                ? `Departure Scenario (${scenarioLabel || 'Shifted ETA'})`
                : isExploratory
                  ? `Exploratory Forecast (+${selectedHourOffset}h)`
                  : 'Original ETA-Based Assessment'}
          </span>
        </div>
        {isSimulation && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-100">
            <p className="font-semibold text-amber-200">
              Source: {checkpoint.weather_source || 'SIMULATED'}
            </p>
            {checkpoint.overridden_fields &&
            Object.keys(checkpoint.overridden_fields).length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-[10px] text-amber-200">
                {Object.entries(checkpoint.overridden_fields).map(([field, diff]) => (
                  <li key={field}>
                    • <span className="font-mono">{field}</span>:{' '}
                    {diff?.original === null || diff?.original === undefined
                      ? 'Unavailable'
                      : diff.original}{' '}
                    → <span className="font-semibold text-white">{diff?.simulated}</span>{' '}
                    <span className="text-amber-300">(SIMULATED)</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-[10px] text-amber-200/80">
                No weather factors overridden at this checkpoint.
              </p>
            )}
          </div>
        )}
        <p>
          <span className="text-slate-400">
            {isSimulation
              ? 'Simulated Arrival (ETA):'
              : isScenario
                ? 'Scenario Arrival (ETA):'
                : 'Est. Truck Arrival (ETA):'}
          </span>{' '}
          <span className="font-medium text-white">
            {checkpoint.estimated_arrival_time
              ? formatEstimatedArrival(checkpoint.estimated_arrival_time)
              : 'Not set (no departure time supplied)'}
          </span>
        </p>
        {displayedForecastTime && (
          <p>
            <span className="text-slate-400">
              {isExploratory ? 'Selected Forecast Time:' : 'Matched Forecast Time:'}
            </span>{' '}
            <span className="font-medium text-sky-200">
              {formatEstimatedArrival(displayedForecastTime)}
            </span>
          </p>
        )}
        <p>
          <span className="text-slate-400">Weather Status:</span>{' '}
          <span
            className={`font-semibold ${
              !isWeatherAvailable
                ? 'text-rose-300'
                : weather.partial_data
                  ? 'text-amber-300'
                  : 'text-emerald-300'
            }`}
          >
            {!isWeatherAvailable
              ? 'UNAVAILABLE'
              : weather.partial_data
                ? 'PARTIAL DATA'
                : `AVAILABLE (${weather.weather_description || 'Loaded'})`}
          </span>
        </p>
      </div>

      {!isWeatherAvailable ? (
        <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-3 text-rose-200">
          {weather.unavailable_reason ||
            'Forecast data is unavailable for this checkpoint arrival time.'}
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-3">
          <div>
            <dt className="text-slate-400">Temperature</dt>
            <dd className="font-semibold text-white">{formatValue(weather.temperature_c, '°C')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Humidity</dt>
            <dd className="font-semibold text-white">{formatValue(weather.humidity_percent, '%')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Wind Speed</dt>
            <dd className="font-semibold text-white">{formatValue(weather.wind_speed_kmh, 'km/h')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Wind Gusts</dt>
            <dd className="font-semibold text-white">{formatValue(weather.wind_gusts_kmh, 'km/h')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Rain</dt>
            <dd className="font-semibold text-white">{formatValue(weather.rain_mm, 'mm')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Precipitation</dt>
            <dd className="font-semibold text-white">{formatValue(weather.precipitation_mm, 'mm')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Snowfall</dt>
            <dd className="font-semibold text-white">{formatValue(weather.snowfall_cm, 'cm')}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Visibility</dt>
            <dd className="font-semibold text-white">
              {weather.visibility_m !== null && weather.visibility_m !== undefined
                ? `${(weather.visibility_m / 1000).toFixed(1)} km`
                : 'Unavailable'}
            </dd>
          </div>
        </dl>
      )}

      {risk ? (
        <div className="space-y-2.5 border-t border-slate-800 pt-3">
          <p className="font-semibold text-slate-200">
            Risk Factor Breakdown ({risk.data_status})
          </p>
          <div className="grid grid-cols-2 gap-2">
            {['wind', 'rain', 'snow', 'visibility'].map((factorKey) => {
              const f = risk.factors?.[factorKey];
              if (!f) {
                return null;
              }
              return (
                <div
                  key={factorKey}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="capitalize text-slate-300">{factorKey}</span>
                    <span className="font-mono text-[11px] font-semibold text-white">
                      {f.available && f.score !== null ? `${f.score}/100` : 'UNKNOWN'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {risk.explanations?.length > 0 && (
            <ul className="space-y-1 text-[11px] text-slate-300">
              {risk.explanations.map((line, idx) => (
                <li key={idx}>• {line}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="border-t border-slate-800 pt-3 text-[11px] text-slate-400">
          Risk assessment has not been run for this route yet; checkpoint is displayed as{' '}
          <span className="font-semibold text-slate-200">UNKNOWN</span>.
        </p>
      )}

      {parentHotspot && (
        <div className="space-y-1 border-t border-slate-800 pt-3">
          <p className="font-semibold text-orange-300">
            Part of Hotspot #{parentHotspot.hotspot_order} ({parentHotspot.severity})
          </p>
          <p className="text-[11px] text-slate-300">{parentHotspot.explanation}</p>
        </div>
      )}

      {dataConfidence && (
        <div className="space-y-1.5 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">Weather Data Confidence</span>
            <WeatherConfidenceBadge
              confidenceLevel={dataConfidence.confidence_level}
              confidenceScore={dataConfidence.confidence_score}
              compact
            />
          </div>
          <p className="text-[11px] text-slate-300">{dataConfidence.explanation}</p>
        </div>
      )}
    </aside>
  );
}
