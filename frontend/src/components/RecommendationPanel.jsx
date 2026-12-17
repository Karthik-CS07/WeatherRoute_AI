import { LOAD_PROFILES, RECOMMENDATION_STATUS_STYLES } from '../utils/constants';
import { formatDuration } from '../utils/formatters';

function StatusBadge({ statusKey }) {
  const style =
    RECOMMENDATION_STATUS_STYLES[statusKey] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  return (
    <span
      className={`inline-flex items-center rounded border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
    >
      {style.label} ({statusKey})
    </span>
  );
}

function RankedRouteCard({ rankedRoute }) {
  const {
    rank,
    route_id: routeId,
    route_name: routeName,
    recommendation_status: routeStatus,
    is_preferred: isPreferred,
    distance_miles: distanceMiles,
    duration_minutes: durationMinutes,
    average_risk_score: averageRiskScore,
    max_risk_score: maxRiskScore,
    weather_coverage_percentage: coveragePct,
    severe_exposure_miles: severeMiles,
    high_exposure_miles: highMiles,
    moderate_exposure_miles: moderateMiles,
    low_exposure_miles: lowMiles,
    unknown_exposure_miles: unknownMiles,
    explanation = [],
    trade_offs: tradeOffs,
    risk_exposure: riskExposure,
  } = rankedRoute;

  return (
    <article
      className={`rounded-lg border p-5 transition-colors ${
        isPreferred
          ? 'border-blue-600 bg-white ring-1 ring-blue-600'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-slate-100 font-mono text-sm font-bold tabular-nums text-slate-800">
            #{rank}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-semibold text-slate-900">{routeName}</h4>
              {isPreferred && (
                <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                  Preferred Available Option
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-slate-500">ID: {routeId}</p>
          </div>
        </div>

        <StatusBadge statusKey={routeStatus} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-500">Distance</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">{distanceMiles} mi</dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-500">Travel Duration</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
            {formatDuration(durationMinutes)}
          </dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-500">Avg / Max Risk</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-900">
            {averageRiskScore !== null ? `${averageRiskScore}/100` : 'N/A'}
            {maxRiskScore !== null ? ` (max ${maxRiskScore})` : ''}
          </dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-red-700">Severe Exposure</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-red-800">{severeMiles} mi</dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-orange-700">High Exposure</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-orange-800">{highMiles} mi</dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-500">Moderate / Low</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-800">
            {moderateMiles} / {lowMiles} mi
          </dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
          <dt className="text-[11px] font-medium text-slate-500">Unknown Exposure</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-slate-800">
            {unknownMiles} mi ({coveragePct}% cov.)
          </dd>
        </div>
      </dl>

      {explanation.length > 0 && (
        <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-700">
          {explanation.map((line, i) => (
            <li key={i}>• {line}</li>
          ))}
        </ul>
      )}

      {tradeOffs && (
        <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3 text-[11px] text-slate-600 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-800">Weather Coverage &amp; Travel Trade-off</p>
            <p className="mt-1">{tradeOffs.weather_coverage}</p>
            <p className="mt-1">{tradeOffs.travel_time_comparison}</p>
            {riskExposure?.estimation_note && (
              <p className="mt-1 text-slate-500">{riskExposure.estimation_note}</p>
            )}
          </div>
          <div>
            <p className="font-semibold text-slate-800">Limitations</p>
            {tradeOffs.limitations?.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {tradeOffs.limitations.map((lim, i) => (
                  <li key={i}>• {lim}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1">
                No elevated weather-risk limitations identified in available forecast data.
              </p>
            )}
          </div>
        </div>
      )}
    </article>
  );
}

export default function RecommendationPanel({
  routes,
  departureDatetime,
  loadProfile,
  onLoadProfileChange,
  recommendationState,
  onEvaluate,
}) {
  if (!routes || routes.length === 0) {
    return null;
  }

  const { status, data, error } = recommendationState;
  const overallStyle =
    RECOMMENDATION_STATUS_STYLES[data?.recommendation_status] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  return (
    <section
      className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="Route recommendations"
    >
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Intelligent Route Recommendation Engine
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            Compare &amp; Rank Route Alternatives ({routes.length}{' '}
            {routes.length === 1 ? 'Route' : 'Routes'})
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Ranks genuine alternatives by severe-risk exposure, high-risk exposure, overall
            weather-risk exposure, forecast coverage, average risk, and travel duration.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div>
            <label
              htmlFor="recommendation-profile-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Load Profile
            </label>
            <select
              id="recommendation-profile-select"
              value={loadProfile}
              onChange={(e) => onLoadProfileChange(e.target.value)}
              disabled={status === 'loading'}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 sm:w-52"
            >
              {LOAD_PROFILES.map((profile) => (
                <option key={profile.key} value={profile.key}>
                  {profile.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onEvaluate}
            disabled={status === 'loading'}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {status === 'loading' && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {status === 'loading'
                ? 'Evaluating Routes...'
                : status === 'loaded'
                  ? 'Re-evaluate Recommendations'
                  : 'Evaluate Route Recommendations'}
            </span>
          </button>
        </div>
      </div>

      {!departureDatetime && status === 'idle' && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          Add a departure date &amp; time above and generate routes to evaluate weather-aware
          route recommendations.
        </p>
      )}

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent"
            aria-hidden="true"
          />
          <span>
            Assessing weather exposure across all route alternatives and computing rankings...
          </span>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Recommendation evaluation failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onEvaluate}
            className="shrink-0 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data && (
        <div className="space-y-4">
          <div className={`rounded-lg border p-5 ${overallStyle.panel}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge statusKey={data.recommendation_status} />
                  <span className="text-xs text-slate-700">
                    {data.routes_evaluated}{' '}
                    {data.routes_evaluated === 1 ? 'route' : 'routes'} evaluated · Profile:{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-900 border border-slate-200">
                      {data.load_profile}
                    </code>
                  </span>
                </div>
                <p className="pt-1 text-sm font-medium text-slate-900">{data.message}</p>
              </div>

              {data.recommended_route_id && (
                <span className="rounded border border-blue-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-blue-800">
                  Preferred: {data.recommended_route_id}
                </span>
              )}
            </div>

            <p className="mt-3 rounded border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
              {data.disclaimer}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Ranked Route Alternatives
            </h4>
            {data.ranked_routes?.map((rankedRoute) => (
              <RankedRouteCard key={rankedRoute.route_id} rankedRoute={rankedRoute} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
