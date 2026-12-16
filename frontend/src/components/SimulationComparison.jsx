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
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${outcomeStyle}`}
              >
                {comparison.outcome_label}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {simulationId}
              </span>
            </div>
            <h4 className="text-base font-semibold text-white">{simulationName}</h4>
            <p className="text-xs text-slate-300">{comparison.explanation}</p>
          </div>

          <span
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              comparison.preferred_route_changed
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {comparison.preferred_route_changed
              ? 'Preferred Route Changed'
              : 'Preferred Route Unchanged'}
          </span>
        </div>

        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-300">BASELINE</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${baseRecStyle.badge}`}
              >
                {comparison.baseline_recommendation_status}
              </span>
            </div>
            <p className="text-slate-200">
              Preferred Route:{' '}
              <strong className="text-white">
                {comparison.baseline_preferred_route_id || 'None'}
              </strong>
            </p>
            <p className="text-[11px] text-slate-400">
              Profile: {baseline.load_profile} · Departure:{' '}
              {baseline.departure_datetime
                ? formatEstimatedArrival(baseline.departure_datetime)
                : 'N/A'}
            </p>
          </div>

          <div className="rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-fuchsia-300">SIMULATED</span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${simRecStyle.badge}`}
              >
                {comparison.simulated_recommendation_status}
              </span>
            </div>
            <p className="text-slate-200">
              Preferred Route:{' '}
              <strong className="text-white">
                {comparison.simulated_preferred_route_id || 'None'}
              </strong>
            </p>
            <p className="text-[11px] text-slate-300">
              Profile: {simulated.load_profile} · Departure:{' '}
              {simulated.departure_datetime
                ? formatEstimatedArrival(simulated.departure_datetime)
                : 'N/A'}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 border-t border-slate-800/80 pt-3 text-xs">
          <p className="font-semibold text-slate-200">
            Simulation Inputs Applied ({inputs.affected_checkpoint_count} checkpoint
            assessment(s) affected)
          </p>
          {inputs.changes_applied?.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {inputs.changes_applied.map((change, idx) => (
                <span
                  key={idx}
                  className="rounded-md border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] text-fuchsia-200"
                >
                  {change}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">
              Baseline-equivalent run (no overrides, delay, or profile changes applied).
            </p>
          )}
        </div>

        <p className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400">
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
