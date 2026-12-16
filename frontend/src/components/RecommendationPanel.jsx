import { LOAD_PROFILES, RECOMMENDATION_STATUS_STYLES } from '../utils/constants';
import { formatDuration } from '../utils/formatters';

function StatusBadge({ statusKey }) {
  const style =
    RECOMMENDATION_STATUS_STYLES[statusKey] ||
    RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-semibold ${style.badge}`}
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
      className={`rounded-xl border p-5 ${
        isPreferred
          ? 'border-sky-500/50 bg-slate-950/80 ring-1 ring-sky-500/20'
          : 'border-slate-800 bg-slate-950/50'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 font-mono text-sm font-bold text-white">
            #{rank}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-base font-semibold text-white">{routeName}</h4>
              {isPreferred && (
                <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                  Preferred Available Option
                </span>
              )}
            </div>
            <p className="font-mono text-xs text-slate-400">ID: {routeId}</p>
          </div>
        </div>

        <StatusBadge statusKey={routeStatus} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-7">
        <div>
          <dt className="text-slate-400">Distance</dt>
          <dd className="mt-0.5 font-semibold text-white">{distanceMiles} mi</dd>
        </div>
        <div>
          <dt className="text-slate-400">Travel Duration</dt>
          <dd className="mt-0.5 font-semibold text-white">
            {formatDuration(durationMinutes)}
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Avg / Max Risk</dt>
          <dd className="mt-0.5 font-semibold text-white">
            {averageRiskScore !== null ? `${averageRiskScore}/100` : 'N/A'}
            {maxRiskScore !== null ? ` (max ${maxRiskScore})` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-red-300">Severe Exposure</dt>
          <dd className="mt-0.5 font-semibold text-red-200">{severeMiles} mi</dd>
        </div>
        <div>
          <dt className="text-orange-300">High Exposure</dt>
          <dd className="mt-0.5 font-semibold text-orange-200">{highMiles} mi</dd>
        </div>
        <div>
          <dt className="text-slate-300">Moderate / Low</dt>
          <dd className="mt-0.5 font-semibold text-slate-200">
            {moderateMiles} / {lowMiles} mi
          </dd>
        </div>
        <div>
          <dt className="text-slate-400">Unknown Exposure</dt>
          <dd className="mt-0.5 font-semibold text-slate-200">
            {unknownMiles} mi ({coveragePct}% cov.)
          </dd>
        </div>
      </dl>

      {explanation.length > 0 && (
        <ul className="mt-4 space-y-1 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
          {explanation.map((line, i) => (
            <li key={i}>• {line}</li>
          ))}
        </ul>
      )}

      {tradeOffs && (
        <div className="mt-3 grid gap-3 border-t border-slate-800/80 pt-3 text-[11px] text-slate-400 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-300">Weather Coverage &amp; Travel Trade-off</p>
            <p className="mt-1">{tradeOffs.weather_coverage}</p>
            <p className="mt-1">{tradeOffs.travel_time_comparison}</p>
            {riskExposure?.estimation_note && (
              <p className="mt-1 text-slate-500">{riskExposure.estimation_note}</p>
            )}
          </div>
          <div>
            <p className="font-semibold text-slate-300">Limitations</p>
            {tradeOffs.limitations?.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {tradeOffs.limitations.map((lim, i) => (
                  <li key={i}>• {lim}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1">No elevated weather-risk limitations identified in available forecast data.</p>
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
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      aria-label="Route recommendations"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Intelligent Route Recommendation Engine
          </p>
          <h3 className="mt-1 text-lg font-semibold text-white">
            Compare &amp; Rank Route Alternatives ({routes.length}{' '}
            {routes.length === 1 ? 'Route' : 'Routes'})
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Ranks genuine alternatives by severe-risk exposure, high-risk exposure, overall
            weather-risk exposure, forecast coverage, average risk, and travel duration.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div>
            <label
              htmlFor="recommendation-profile-select"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Load Profile
            </label>
            <select
              id="recommendation-profile-select"
              value={loadProfile}
              onChange={(e) => onLoadProfileChange(e.target.value)}
              disabled={status === 'loading'}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 sm:w-52"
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
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === 'loading' && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950 border-t-transparent"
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
        <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs text-slate-400">
          Add a departure date &amp; time above and generate routes to evaluate weather-aware
          route recommendations.
        </p>
      )}

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent"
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
          className="flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Recommendation evaluation failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onEvaluate}
            className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-1.5 font-medium text-rose-100 hover:bg-rose-900/60"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data && (
        <div className="space-y-4">
          <div className={`rounded-xl border p-5 ${overallStyle.panel}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StatusBadge statusKey={data.recommendation_status} />
                  <span className="text-xs text-slate-300">
                    {data.routes_evaluated}{' '}
                    {data.routes_evaluated === 1 ? 'route' : 'routes'} evaluated · Profile:{' '}
                    <code className="text-slate-100">{data.load_profile}</code>
                  </span>
                </div>
                <p className="pt-1 text-sm font-medium text-white">{data.message}</p>
              </div>

              {data.recommended_route_id && (
                <span className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-1.5 font-mono text-xs text-sky-300">
                  Preferred: {data.recommended_route_id}
                </span>
              )}
            </div>

            <p className="mt-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
              {data.disclaimer}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-white">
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
