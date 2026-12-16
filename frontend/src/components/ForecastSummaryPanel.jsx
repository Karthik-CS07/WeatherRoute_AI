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
      className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs"
      aria-label="Selected forecast hour summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-white">
            Forecast Hour Summary — {routeName} (+{selectedHourOffset}h)
          </p>
          <p className="text-[11px] text-slate-400">
            {selectedForecastTime
              ? formatEstimatedArrival(selectedForecastTime)
              : 'Timestamp unavailable'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-300">
            {availableCount} Available
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
            {unavailableCount} Unavailable
          </span>
        </div>
      </div>

      {availableCount === 0 ? (
        <div
          role="status"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-200"
        >
          No forecast data is available for any checkpoint at +{selectedHourOffset}h.
        </div>
      ) : (
        <dl className="grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3 sm:grid-cols-4">
          <div>
            <dt className="text-slate-400">Avg Checkpoint Temp</dt>
            <dd className="mt-0.5 text-sm font-semibold text-white">
              {averageTemperatureC !== null ? `${averageTemperatureC} °C` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Max Wind Gust</dt>
            <dd className="mt-0.5 text-sm font-semibold text-white">
              {maxWindGustKmh !== null ? `${maxWindGustKmh} km/h` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Max Precipitation</dt>
            <dd className="mt-0.5 text-sm font-semibold text-white">
              {maxPrecipitationMm !== null ? `${maxPrecipitationMm} mm` : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Highest Checkpoint Risk</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${riskStyle.badge}`}
              >
                {riskLevel}
                {highestRisk ? ` (${highestRisk.overall_risk_score}/100)` : ''}
              </span>
              {highestRisk && (
                <span className="text-[11px] text-slate-400">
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
