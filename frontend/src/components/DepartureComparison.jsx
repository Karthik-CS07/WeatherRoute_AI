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
      <div className={`rounded-lg border p-5 ${statusStyle.panel}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2.5 py-0.5 text-xs font-semibold ${statusStyle.badge}`}
              >
                {statusStyle.label} ({advisorData.recommendation_status})
              </span>
              {recommendedScenario && (
                <span className="text-xs font-medium text-slate-700">
                  Best Departure:{' '}
                  <strong className="text-slate-900">
                    {recommendedScenario.display_label}
                  </strong>{' '}
                  ({formatEstimatedArrival(recommendedScenario.departure_datetime)})
                </span>
              )}
            </div>
            <p className="text-sm font-medium text-slate-900">
              {advisorData.recommendation_explanation}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {advisorData.benefits?.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="font-semibold text-emerald-800">Weather Benefits</p>
              <ul className="mt-1 space-y-1 text-slate-700">
                {advisorData.benefits.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {advisorData.trade_offs?.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="font-semibold text-amber-800">Trade-offs &amp; Caution</p>
              <ul className="mt-1 space-y-1 text-slate-700">
                {advisorData.trade_offs.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          {advisorData.unavailable_notes?.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="font-semibold text-red-800">
                Unavailable Forecast Limitations
              </p>
              <ul className="mt-1 space-y-1 text-slate-700">
                {advisorData.unavailable_notes.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <p className="mt-3 rounded border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
          {advisorData.disclaimer}
        </p>
      </div>

      {selectedScenario?.routes?.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold text-slate-900">
              Route Alternatives for {selectedScenario.display_label} (
              {formatEstimatedArrival(selectedScenario.departure_datetime)})
            </h4>
            <span className="text-[11px] text-slate-500">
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
                  className={`rounded-md border p-3 ${
                    isActive
                      ? 'border-blue-600 bg-white ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      #{idx + 1} {rt.route_name}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${rStyle.badge}`}
                    >
                      {rt.risk_level}
                      {rt.risk_score !== null ? ` (${rt.risk_score}/100)` : ''}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] tabular-nums text-slate-600">
                    {rt.distance_miles} mi · {formatDuration(rt.duration_minutes)} · ETA{' '}
                    {formatEstimatedArrival(rt.estimated_arrival_datetime)}
                  </p>
                  <p className="mt-1.5 text-[11px] tabular-nums text-slate-700">
                    Sev: {rt.severe_exposure_miles} mi · High: {rt.high_exposure_miles} mi ·
                    Unk: {rt.unknown_exposure_miles} mi ({rt.weather_coverage_percentage}%)
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectRoute(rt.route_id)}
                    className={`mt-2.5 inline-flex w-full items-center justify-center rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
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
