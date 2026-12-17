import { RISK_LEVEL_STYLES } from '../utils/constants';
import { formatEstimatedArrival } from '../utils/formatters';

export default function ForecastSummaryPanel({ summary, routeName, isLoaded }) {
  if (!isLoaded || !summary) {
    return null;
  }

  const {
    selectedHourOffset,
    selectedForecastTime,
    availableCount,
    unavailableCount,
    averageTemperatureC,
    maxWindGustKmh,
    maxPrecipitationMm,
    highestRisk,
  } = summary;

  const riskLevel = highestRisk?.risk_level || 'UNKNOWN';
  const riskStyle = RISK_LEVEL_STYLES[riskLevel] || RISK_LEVEL_STYLES.UNKNOWN;

  return (
    <section
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs shadow-xs"
      aria-label="Selected forecast hour summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-slate-900">
            Forecast Hour Summary — {routeName} (+{selectedHourOffset}h)
          </p>
          <p className="text-[11px] text-slate-500">
            {selectedForecastTime
              ? formatEstimatedArrival(selectedForecastTime)
              : 'Timestamp unavailable'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 tabular-nums">
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
            {availableCount} Available
          </span>
          <span className="rounded border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
            {unavailableCount} Unavailable
          </span>
        </div>
      </div>

      {availableCount === 0 ? (
        <div
          role="status"
          className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800"
        >
          No forecast data is available for any checkpoint at +{selectedHourOffset}h.
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-4">
          <div>
            <dt className="text-slate-500">Avg Checkpoint Temp</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {averageTemperatureC !== null ? `${averageTemperatureC} °C` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Max Wind Gust</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {maxWindGustKmh !== null ? `${maxWindGustKmh} km/h` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Max Precipitation</dt>
            <dd className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {maxPrecipitationMm !== null ? `${maxPrecipitationMm} mm` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Highest Checkpoint Risk</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${riskStyle.badge}`}
              >
                {riskLevel}
                {highestRisk ? ` (${highestRisk.overall_risk_score}/100)` : ''}
              </span>
              {highestRisk && (
                <span className="text-[11px] text-slate-500">
                  CP #{highestRisk.checkpoint_order}
                </span>
              )}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
