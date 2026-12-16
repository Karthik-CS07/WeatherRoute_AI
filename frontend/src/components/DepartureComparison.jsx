import {
  RECOMMENDATION_STATUS_STYLES,
  RISK_LEVEL_STYLES,
} from '../utils/constants';
import { formatDuration, formatEstimatedArrival } from '../utils/formatters';

export default function DepartureComparison({
  advisorData,
  selectedScenario,
  activeRouteId,
  onSelectRoute,
}) {
  if (!advisorData) {
    return null;
  }

  const statusStyle =
    RECOMMENDATION_STATUS_STYLES[advisorData.recommendation_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  const recommendedScenario = advisorData.scenarios?.find(
    (s) => s.scenario_id === advisorData.recommended_scenario_id
  );

  return (
    <div className="space-y-4">
      <div className={`rounded-xl border p-5 ${statusStyle.panel}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${statusStyle.badge}`}
              >
                {statusStyle.label} ({advisorData.recommendation_status})
              </span>
              {recommendedScenario && (
                <span className="text-xs font-medium text-slate-200">
                  Best Departure:{' '}
                  <strong className="text-white">
                    {recommendedScenario.display_label}
                  </strong>{' '}
                  ({formatEstimatedArrival(recommendedScenario.departure_datetime)})
                </span>
              )}
            </div>
            <p className="text-sm font-medium text-white">
              {advisorData.recommendation_explanation}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {advisorData.benefits?.length > 0 && (
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
              <p className="font-semibold text-emerald-300">Weather Benefits</p>
              <ul className="mt-1 space-y-1 text-slate-300">
                {advisorData.benefits.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {advisorData.trade_offs?.length > 0 && (
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
              <p className="font-semibold text-amber-300">Trade-offs &amp; Caution</p>
              <ul className="mt-1 space-y-1 text-slate-300">
                {advisorData.trade_offs.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {advisorData.unavailable_notes?.length > 0 && (
            <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-3">
              <p className="font-semibold text-rose-300">
                Unavailable Forecast Limitations
              </p>
              <ul className="mt-1 space-y-1 text-slate-300">
                {advisorData.unavailable_notes.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <p className="mt-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
          {advisorData.disclaimer}
        </p>
      </div>

      {selectedScenario?.routes?.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold text-white">
              Route Alternatives for {selectedScenario.display_label} (
              {formatEstimatedArrival(selectedScenario.departure_datetime)})
            </h4>
            <span className="text-[11px] text-slate-400">
              Original Phase 5 route recommendations remain preserved above.
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {selectedScenario.routes.map((rt, idx) => {
              const rStyle =
                RISK_LEVEL_STYLES[rt.risk_level] || RISK_LEVEL_STYLES.UNKNOWN;
              const isActive = rt.route_id === activeRouteId;
              return (
                <div
                  key={rt.route_id}
                  className={`rounded-lg border p-3 ${
                    isActive
                      ? 'border-sky-500/60 bg-slate-900/90'
                      : 'border-slate-800 bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">
                      #{idx + 1} {rt.route_name}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${rStyle.badge}`}
                    >
                      {rt.risk_level}
                      {rt.risk_score !== null ? ` (${rt.risk_score}/100)` : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {rt.distance_miles} mi · {formatDuration(rt.duration_minutes)} · ETA{' '}
                    {formatEstimatedArrival(rt.estimated_arrival_datetime)}
                  </p>
                  <p className="mt-1.5 text-[11px] text-slate-300">
                    Sev: {rt.severe_exposure_miles} mi · High: {rt.high_exposure_miles} mi ·
                    Unk: {rt.unknown_exposure_miles} mi ({rt.weather_coverage_percentage}%)
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectRoute(rt.route_id)}
                    className="mt-2.5 inline-flex w-full items-center justify-center rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                  >
                    {isActive ? 'Active Route on Map' : 'Inspect Route on Map'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
