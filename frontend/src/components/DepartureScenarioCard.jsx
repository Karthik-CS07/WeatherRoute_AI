import { RISK_LEVEL_STYLES } from '../utils/constants';
import { formatEstimatedArrival } from '../utils/formatters';

export default function DepartureScenarioCard({
  scenario,
  isSelected,
  onSelect,
}) {
  const riskLevel = scenario.risk_level || 'UNKNOWN';
  const riskStyle = RISK_LEVEL_STYLES[riskLevel] || RISK_LEVEL_STYLES.UNKNOWN;
  const isRecommended = Boolean(scenario.is_recommended);
  const isUnavailable = scenario.availability_status === 'UNAVAILABLE';

  return (
    <article
      className={`flex flex-col justify-between rounded-xl border p-4 text-xs transition ${
        isSelected
          ? 'border-sky-500/70 bg-slate-950/90 ring-1 ring-sky-500/40'
          : isRecommended
            ? 'border-emerald-500/40 bg-slate-950/70'
            : 'border-slate-800 bg-slate-950/50 hover:border-slate-700'
      }`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-800/80 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                #{scenario.rank}
              </span>
              <h4 className="text-sm font-semibold text-white">
                {scenario.display_label}
              </h4>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Best route: <span className="text-slate-200">{scenario.best_route_name}</span>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {isRecommended && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                Recommended
              </span>
            )}
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${riskStyle.badge}`}
            >
              {riskLevel}
              {scenario.risk_score !== null && scenario.risk_score !== undefined
                ? ` (${scenario.risk_score}/100)`
                : ''}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2.5">
          <div>
            <dt className="text-slate-400">Departure</dt>
            <dd className="mt-0.5 font-medium text-white">
              {formatEstimatedArrival(scenario.departure_datetime)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Est. Arrival</dt>
            <dd className="mt-0.5 font-medium text-white">
              {formatEstimatedArrival(scenario.estimated_arrival_datetime)}
            </dd>
          </div>
          <div>
            <dt className="text-red-300">Severe Exposure</dt>
            <dd className="mt-0.5 font-semibold text-red-200">
              {scenario.severe_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-orange-300">High Exposure</dt>
            <dd className="mt-0.5 font-semibold text-orange-200">
              {scenario.high_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Unknown Exposure</dt>
            <dd className="mt-0.5 font-semibold text-slate-200">
              {scenario.unknown_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-slate-400">Coverage / Status</dt>
            <dd className="mt-0.5 font-semibold text-slate-200">
              {scenario.best_route_weather_coverage_percentage}% ·{' '}
              <span
                className={
                  isUnavailable
                    ? 'text-rose-300'
                    : scenario.assessment_status === 'PARTIAL'
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                }
              >
                {scenario.assessment_status}
              </span>
            </dd>
          </div>
        </dl>
      </div>

      <button
        type="button"
        onClick={() => onSelect(scenario.scenario_id)}
        aria-pressed={isSelected}
        className={`mt-4 inline-flex w-full items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
          isSelected
            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
            : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600 hover:bg-slate-700'
        }`}
      >
        {isSelected ? 'Selected Scenario on Map' : 'Inspect Scenario on Map'}
      </button>
    </article>
  );
}
