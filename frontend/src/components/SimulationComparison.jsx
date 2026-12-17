import SimulationResultCard from './SimulationResultCard';
import {
  RECOMMENDATION_STATUS_STYLES,
  SIMULATION_OUTCOME_STYLES,
} from '../utils/constants';
import { formatEstimatedArrival } from '../utils/formatters';

export default function SimulationComparison({ simulationData }) {
  if (!simulationData) {
    return null;
  }

  const {
    simulation_id: simulationId,
    simulation_name: simulationName,
    inputs_summary: inputs,
    baseline,
    simulated,
    comparison,
    disclaimer,
  } = simulationData;

  const outcomeStyle =
    SIMULATION_OUTCOME_STYLES[comparison.outcome_label] ||
    SIMULATION_OUTCOME_STYLES.UNCHANGED;

  const baseRecStyle =
    RECOMMENDATION_STATUS_STYLES[comparison.baseline_recommendation_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;
  const simRecStyle =
    RECOMMENDATION_STATUS_STYLES[comparison.simulated_recommendation_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${outcomeStyle}`}
              >
                {comparison.outcome_label}
              </span>
              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                [SIMULATED]
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {simulationId}
              </span>
            </div>
            <h4 className="text-base font-semibold text-slate-900">{simulationName}</h4>
            <p className="text-xs text-slate-700">{comparison.explanation}</p>
          </div>

          <span
            className={`rounded border px-3 py-1.5 text-xs font-semibold ${
              comparison.preferred_route_changed
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {comparison.preferred_route_changed
              ? 'Preferred Route Changed'
              : 'Preferred Route Unchanged'}
          </span>
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="space-y-1.5 rounded-md border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wide text-slate-600">
                BASELINE (ACTUAL FORECAST)
              </span>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${baseRecStyle.badge}`}
              >
                {comparison.baseline_recommendation_status}
              </span>
            </div>
            <p className="text-slate-700">
              Preferred Route:{' '}
              <strong className="text-slate-900">
                {comparison.baseline_preferred_route_id || 'None'}
              </strong>
            </p>
            <p className="text-[11px] text-slate-500">
              Profile: {baseline.load_profile} · Departure:{' '}
              {baseline.departure_datetime
                ? formatEstimatedArrival(baseline.departure_datetime)
                : 'N/A'}
            </p>
          </div>

          <div className="space-y-1.5 rounded-md border border-slate-200 border-l-4 border-l-blue-700 bg-blue-50/40 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold uppercase tracking-wide text-blue-800">
                [SIMULATED] WHAT-IF
              </span>
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${simRecStyle.badge}`}
              >
                {comparison.simulated_recommendation_status}
              </span>
            </div>
            <p className="text-slate-700">
              Preferred Route:{' '}
              <strong className="text-slate-900">
                {comparison.simulated_preferred_route_id || 'None'}
              </strong>
            </p>
            <p className="text-[11px] text-slate-600">
              Profile: {simulated.load_profile} · Departure:{' '}
              {simulated.departure_datetime
                ? formatEstimatedArrival(simulated.departure_datetime)
                : 'N/A'}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-slate-200 pt-3 text-xs">
          <p className="font-semibold text-slate-800">
            Simulation Inputs Applied ({inputs.affected_checkpoint_count} checkpoint
            assessment(s) affected)
          </p>
          {inputs.changes_applied?.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {inputs.changes_applied.map((change, idx) => (
                <span
                  key={idx}
                  className="rounded border border-blue-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-blue-800"
                >
                  [SIMULATED] {change}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-600">
              Baseline-equivalent run (no overrides, delay, or profile changes applied).
            </p>
          )}
        </div>

        <p className="rounded border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
          {disclaimer}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {comparison.per_route?.map((routeDelta) => (
          <SimulationResultCard key={routeDelta.route_id} routeDelta={routeDelta} />
        ))}
      </div>
    </div>
  );
}
