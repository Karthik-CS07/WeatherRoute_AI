import { LOAD_PROFILES, RISK_LEVEL_STYLES } from '../utils/constants';
import { formatEstimatedArrival } from '../utils/formatters';

const FACTOR_LABELS = [
  { key: 'wind', label: 'Wind' },
  { key: 'rain', label: 'Rain / Precip' },
  { key: 'snow', label: 'Snowfall' },
  { key: 'visibility', label: 'Visibility' },
];

function RiskBadge({ level, score = null }) {
  const style = RISK_LEVEL_STYLES[level] || RISK_LEVEL_STYLES.UNKNOWN;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${style.badge}`}
    >
      <span>{level}</span>
      {score !== null && score !== undefined && <span>({score}/100)</span>}
    </span>
  );
}

function CheckpointRiskCard({ checkpoint }) {
  const assessment = checkpoint.risk_assessment;
  const {
    factors,
    overall_risk_score: overallScore,
    risk_level: riskLevel,
    data_status: dataStatus,
    explanations = [],
  } = assessment;

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-slate-200 bg-slate-100 px-1.5 font-mono text-xs font-semibold tabular-nums text-slate-800">
              #{checkpoint.checkpoint_order}
            </span>
            <span className="text-sm font-semibold text-slate-900">
              {checkpoint.distance_from_origin_miles} mi from origin
            </span>
          </div>
          <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            Lat {checkpoint.latitude}, Lon {checkpoint.longitude} · ETA{' '}
            {formatEstimatedArrival(checkpoint.estimated_arrival_time)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-700">
            Data: {dataStatus}
          </span>
          <RiskBadge level={riskLevel} score={overallScore} />
        </div>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {FACTOR_LABELS.map(({ key, label }) => {
          const factor = factors?.[key];
          if (!factor) {
            return null;
          }
          return (
            <div
              key={key}
              className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-slate-800">{label}</span>
                <RiskBadge level={factor.risk_level} />
              </div>
              <p className="mt-1.5 text-sm font-bold tabular-nums text-slate-900">
                {factor.available && factor.score !== null ? `${factor.score} / 100` : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                {factor.explanation}
              </p>
            </div>
          );
        })}
      </div>

      {explanations.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-xs text-slate-700">
          {explanations.map((line, idx) => (
            <li key={idx}>• {line}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

export default function RiskAssessmentPanel({
  route,
  weatherData,
  loadProfile,
  onLoadProfileChange,
  riskState,
  onAssessRisk,
}) {
  if (!route || !weatherData?.checkpoints?.length) {
    return null;
  }

  const selectedProfileMeta =
    LOAD_PROFILES.find((p) => p.key === loadProfile) || LOAD_PROFILES[0];
  const status = riskState?.status || 'idle';
  const data = riskState?.data;
  const error = riskState?.error;
  const summary = data?.route_summary;

  return (
    <section
      className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="Route weather risk assessment"
    >
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Weather &amp; Load-Sensitive Risk Engine
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            Risk Assessment — {route.route_name} ({route.route_id})
          </h3>
          <p className="mt-1 text-xs text-slate-600">{selectedProfileMeta.description}</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div>
            <label
              htmlFor="load-profile-select"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Vehicle / Load Profile
            </label>
            <select
              id="load-profile-select"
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
            onClick={onAssessRisk}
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
                ? 'Assessing Risk...'
                : status === 'loaded'
                  ? 'Re-run Risk Assessment'
                  : 'Assess Route Risk'}
            </span>
          </button>
        </div>
      </div>

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Risk assessment failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onAssessRisk}
            className="shrink-0 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && summary && (
        <div className="space-y-5">
          <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900">
                Route-Level Risk Summary ({data.load_profile?.label}
                {data.load_profile?.is_default ? ' — Default' : ''})
              </h4>
              <span className="text-xs tabular-nums text-slate-600">
                Available assessments: {summary.available_assessment_count} /{' '}
                {summary.total_checkpoints} ({summary.available_assessment_percentage}%)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {[
                { label: 'LOW', count: summary.low_risk_count },
                { label: 'MODERATE', count: summary.moderate_risk_count },
                { label: 'HIGH', count: summary.high_risk_count },
                { label: 'SEVERE', count: summary.severe_risk_count },
                { label: 'UNKNOWN', count: summary.unknown_risk_count },
              ].map((item) => {
                const tileStyle = RISK_LEVEL_STYLES[item.label].tile;
                return (
                  <div
                    key={item.label}
                    className={`rounded-md border px-3 py-2.5 text-center ${tileStyle}`}
                  >
                    <p className="text-[11px] font-semibold">{item.label}</p>
                    <p className="mt-0.5 text-lg font-bold tabular-nums">{item.count}</p>
                  </div>
                );
              })}
            </div>

            <div className="grid gap-3 border-t border-slate-200 pt-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-600">Average Checkpoint Score:</span>{' '}
                <span className="font-semibold tabular-nums text-slate-900">
                  {summary.average_risk_score !== null
                    ? `${summary.average_risk_score} / 100`
                    : 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-slate-600">Highest Checkpoint Score:</span>{' '}
                <span className="font-semibold tabular-nums text-slate-900">
                  {summary.highest_risk_score !== null
                    ? `${summary.highest_risk_score} / 100`
                    : 'Unavailable'}
                </span>
              </div>
              <div>
                <span className="text-slate-600">Peak Risk Checkpoint:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {summary.highest_risk_checkpoint
                    ? `#${summary.highest_risk_checkpoint.checkpoint_order} (${summary.highest_risk_checkpoint.distance_from_origin_miles} mi, ${summary.highest_risk_checkpoint.risk_level})`
                    : 'None available'}
                </span>
              </div>
            </div>

            <p className="rounded border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
              {summary.disclaimer}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Checkpoint Risk Breakdown ({data.checkpoints?.length || 0})
            </h4>
            {data.checkpoints?.map((cp) => (
              <CheckpointRiskCard key={cp.checkpoint_id} checkpoint={cp} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
