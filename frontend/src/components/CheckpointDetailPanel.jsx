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
        className="flex h-full flex-col justify-center rounded-md border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-600"
        aria-label="Checkpoint detail panel"
      >
        <p className="font-semibold text-slate-900">Checkpoint Inspector</p>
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
      className="space-y-4 rounded-md border border-slate-200 bg-white p-5 text-xs shadow-xs"
      aria-label="Selected checkpoint details"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p className="font-semibold uppercase tracking-wider text-blue-700">
            {routeName} · Checkpoint #{checkpoint.checkpoint_order}
          </p>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            Lat {checkpoint.latitude}, Lon {checkpoint.longitude}
          </p>
          <p className="mt-0.5 text-slate-700">
            {checkpoint.distance_from_origin_miles} mi from origin
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${riskStyle.badge}`}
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
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div>
          <span
            className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
              isSimulation
                ? 'border-blue-300 bg-blue-50 text-blue-800'
                : isScenario
                  ? 'border-slate-300 bg-slate-100 text-slate-800'
                  : isExploratory
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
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
          <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2.5 text-[11px] text-slate-800">
            <p className="font-semibold text-blue-900">
              Source: {checkpoint.weather_source || 'SIMULATED'}
            </p>
            {checkpoint.overridden_fields &&
            Object.keys(checkpoint.overridden_fields).length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-[11px] text-slate-700">
                {Object.entries(checkpoint.overridden_fields).map(([field, diff]) => (
                  <li key={field}>
                    • <span className="font-mono">{field}</span>:{' '}
                    {diff?.original === null || diff?.original === undefined
                      ? 'Unavailable'
                      : diff.original}{' '}
                    → <span className="font-semibold text-slate-900">{diff?.simulated}</span>{' '}
                    <span className="font-medium text-blue-800">(SIMULATED)</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-600">
                No weather factors overridden at this checkpoint.
              </p>
            )}
          </div>
        )}
        <p>
          <span className="text-slate-500">
            {isSimulation
              ? 'Simulated Arrival (ETA):'
              : isScenario
                ? 'Scenario Arrival (ETA):'
                : 'Est. Truck Arrival (ETA):'}
          </span>{' '}
          <span className="font-medium text-slate-900">
            {checkpoint.estimated_arrival_time
              ? formatEstimatedArrival(checkpoint.estimated_arrival_time)
              : 'Not set (no departure time supplied)'}
          </span>
        </p>
        {displayedForecastTime && (
          <p>
            <span className="text-slate-500">
              {isExploratory ? 'Selected Forecast Time:' : 'Matched Forecast Time:'}
            </span>{' '}
            <span className="font-medium text-slate-900">
              {formatEstimatedArrival(displayedForecastTime)}
            </span>
          </p>
        )}
        <p>
          <span className="text-slate-500">Weather Status:</span>{' '}
          <span
            className={`font-semibold ${
              !isWeatherAvailable
                ? 'text-red-700'
                : weather.partial_data
                  ? 'text-amber-800'
                  : 'text-emerald-800'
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
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-red-800">
          {weather.unavailable_reason ||
            'Forecast data is unavailable for this checkpoint arrival time.'}
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-2.5 border-t border-slate-200 pt-3">
          <div>
            <dt className="text-slate-500">Temperature</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.temperature_c, '°C')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Humidity</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.humidity_percent, '%')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Wind Speed</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.wind_speed_kmh, 'km/h')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Wind Gusts</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.wind_gusts_kmh, 'km/h')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Rain</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.rain_mm, 'mm')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Precipitation</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.precipitation_mm, 'mm')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Snowfall</dt>
            <dd className="font-semibold text-slate-900">{formatValue(weather.snowfall_cm, 'cm')}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Visibility</dt>
            <dd className="font-semibold text-slate-900">
              {weather.visibility_m !== null && weather.visibility_m !== undefined
                ? `${(weather.visibility_m / 1000).toFixed(1)} km`
                : 'Unavailable'}
            </dd>
          </div>
        </dl>
      )}

      {risk ? (
        <div className="space-y-2.5 border-t border-slate-200 pt-3">
          <p className="font-semibold text-slate-900">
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
                  className="rounded border border-slate-200 bg-slate-50 p-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="capitalize text-slate-600">{factorKey}</span>
                    <span className="font-mono text-[11px] font-semibold text-slate-900">
                      {f.available && f.score !== null ? `${f.score}/100` : 'UNKNOWN'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {risk.explanations?.length > 0 && (
            <ul className="space-y-1 text-[11px] text-slate-600">
              {risk.explanations.map((line, idx) => (
                <li key={idx}>• {line}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="border-t border-slate-200 pt-3 text-[11px] text-slate-600">
          Risk assessment has not been run for this route yet; checkpoint is displayed as{' '}
          <span className="font-semibold text-slate-900">UNKNOWN</span>.
        </p>
      )}

      {parentHotspot && (
        <div className="space-y-1 border-t border-slate-200 pt-3">
          <p className="font-semibold text-orange-800">
            Part of Hotspot #{parentHotspot.hotspot_order} ({parentHotspot.severity})
          </p>
          <p className="text-[11px] text-slate-600">{parentHotspot.explanation}</p>
        </div>
      )}

      {dataConfidence && (
        <div className="space-y-1.5 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Weather Data Confidence</span>
            <WeatherConfidenceBadge
              confidenceLevel={dataConfidence.confidence_level}
              confidenceScore={dataConfidence.confidence_score}
              compact
            />
          </div>
          <p className="text-[11px] text-slate-600">{dataConfidence.explanation}</p>
        </div>
      )}
    </aside>
  );
}
