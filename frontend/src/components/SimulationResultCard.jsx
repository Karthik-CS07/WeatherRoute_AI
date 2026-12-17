import {
  RECOMMENDATION_STATUS_STYLES,
  SIMULATION_OUTCOME_STYLES,
} from '../utils/constants';

function formatDelta(delta, suffix = '') {
  if (delta === null || delta === undefined) {
    return 'N/A';
  }
  if (delta > 0) {
    return `+${delta}${suffix}`;
  }
  return `${delta}${suffix}`;
}

export default function SimulationResultCard({ routeDelta }) {
  const outcomeStyle =
    SIMULATION_OUTCOME_STYLES[routeDelta.outcome_label] ||
    SIMULATION_OUTCOME_STYLES.UNCHANGED;

  const baseStatusStyle =
    RECOMMENDATION_STATUS_STYLES[routeDelta.baseline_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;
  const simStatusStyle =
    RECOMMENDATION_STATUS_STYLES[routeDelta.simulated_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  return (
    <article className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 text-xs shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{routeDelta.route_name}</h4>
          <p className="font-mono text-[11px] tabular-nums text-slate-500">
            ID: {routeDelta.route_id} · Risk Delta:{' '}
            <strong className="text-slate-900">
              {formatDelta(routeDelta.risk_score_change, ' pts')}
            </strong>
          </p>
        </div>

        <span
          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${outcomeStyle}`}
        >
          {routeDelta.outcome_label}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-slate-600">
              BASELINE
            </span>
            <span className="font-mono text-[10px] tabular-nums text-slate-500">
              Rank #{routeDelta.baseline_rank}
            </span>
          </div>
          <p className="text-sm font-bold tabular-nums text-slate-900">
            {routeDelta.baseline_risk_score !== null
              ? `${routeDelta.baseline_risk_score} / 100`
              : 'N/A'}
          </p>
          <span
            className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${baseStatusStyle.badge}`}
          >
            {routeDelta.baseline_status}
          </span>
          <div className="space-y-0.5 pt-1 text-[11px] tabular-nums text-slate-600">
            <p>Severe: {routeDelta.baseline_severe_exposure_miles} mi</p>
            <p>High: {routeDelta.baseline_high_exposure_miles} mi</p>
            <p>Unknown: {routeDelta.baseline_unknown_exposure_miles} mi</p>
          </div>
        </div>

        <div className="space-y-2 rounded-md border border-slate-200 border-l-4 border-l-blue-700 bg-blue-50/40 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold uppercase tracking-wide text-blue-800">
              [SIMULATED]
            </span>
            <span className="font-mono text-[10px] tabular-nums text-slate-600">
              Rank #{routeDelta.simulated_rank}
            </span>
          </div>
          <p className="text-sm font-bold tabular-nums text-slate-900">
            {routeDelta.simulated_risk_score !== null
              ? `${routeDelta.simulated_risk_score} / 100`
              : 'N/A'}
          </p>
          <span
            className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold ${simStatusStyle.badge}`}
          >
            {routeDelta.simulated_status}
          </span>
          <div className="space-y-0.5 pt-1 text-[11px] tabular-nums text-slate-700">
            <p>
              Severe: {routeDelta.simulated_severe_exposure_miles} mi (
              {formatDelta(routeDelta.severe_exposure_change_miles)})
            </p>
            <p>
              High: {routeDelta.simulated_high_exposure_miles} mi (
              {formatDelta(routeDelta.high_exposure_change_miles)})
            </p>
            <p>
              Unknown: {routeDelta.simulated_unknown_exposure_miles} mi (
              {formatDelta(routeDelta.unknown_exposure_change_miles)})
            </p>
          </div>
        </div>
      </div>
    </article>
  );
}
