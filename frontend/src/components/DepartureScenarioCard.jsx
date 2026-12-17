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
      className={`flex flex-col justify-between rounded-lg border p-4 text-xs transition-colors ${
        isSelected
          ? 'border-blue-600 bg-white ring-1 ring-blue-600'
          : isRecommended
            ? 'border-emerald-300 bg-emerald-50/40'
            : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-700">
                #{scenario.rank}
              </span>
              <h4 className="text-sm font-semibold text-slate-900">
                {scenario.display_label}
              </h4>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">
              Best route:{' '}
              <span className="font-medium text-slate-900">{scenario.best_route_name}</span>
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {isRecommended && (
              <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                Recommended
              </span>
            )}
            <span
              className={`rounded border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${riskStyle.badge}`}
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
            <dt className="text-slate-500">Departure</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-slate-900">
              {formatEstimatedArrival(scenario.departure_datetime)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Est. Arrival</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-slate-900">
              {formatEstimatedArrival(scenario.estimated_arrival_datetime)}
            </dd>
          </div>
          <div>
            <dt className="text-red-700">Severe Exposure</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-red-800">
              {scenario.severe_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-orange-700">High Exposure</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-orange-800">
              {scenario.high_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Unknown Exposure</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-800">
              {scenario.unknown_exposure_miles} mi
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Coverage / Status</dt>
            <dd className="mt-0.5 font-semibold tabular-nums text-slate-800">
              {scenario.best_route_weather_coverage_percentage}% ·{' '}
              <span
                className={
                  isUnavailable
                    ? 'text-red-700'
                    : scenario.assessment_status === 'PARTIAL'
                      ? 'text-amber-800'
                      : 'text-emerald-800'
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
        className={`mt-4 inline-flex w-full items-center justify-center rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
          isSelected
            ? 'border-blue-700 bg-blue-700 text-white'
            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        {isSelected ? 'Selected Scenario on Map' : 'Inspect Scenario on Map'}
      </button>
    </article>
  );
}
