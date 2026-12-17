import { useCallback, useEffect, useState } from 'react';

import WeatherConfidenceBadge from '../components/WeatherConfidenceBadge';
import {
  deleteRecommendationHistory,
  deleteRouteHistory,
  deleteSimulationHistory,
  fetchHistorySummary,
  fetchRecommendationHistory,
  fetchRouteHistory,
  fetchRouteHistoryDetail,
  fetchSimulationHistory,
} from '../services/api';
import {
  RECOMMENDATION_STATUS_STYLES,
  SIMULATION_OUTCOME_STYLES,
} from '../utils/constants';
import { formatDuration, formatEstimatedArrival } from '../utils/formatters';

const TABS = [
  { key: 'routes', label: 'Route History' },
  { key: 'recommendations', label: 'Recommendation History' },
  { key: 'simulations', label: 'Simulation History' },
];

export default function HistoryPage({ user, onBackToDashboard }) {
  const [activeTab, setActiveTab] = useState('routes');
  const [summary, setSummary] = useState(null);
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [status, setStatus] = useState('loading'); // 'loading' | 'loaded' | 'error'
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadData = useCallback(async (tab, pageNum) => {
    setStatus('loading');
    setError(null);
    try {
      const [summaryRes, listRes] = await Promise.all([
        fetchHistorySummary(),
        tab === 'routes'
          ? fetchRouteHistory({ page: pageNum, pageSize: 10 })
          : tab === 'recommendations'
            ? fetchRecommendationHistory({ page: pageNum, pageSize: 10 })
            : fetchSimulationHistory({ page: pageNum, pageSize: 10 }),
      ]);
      setSummary(summaryRes);
      setRecords(listRes.results || []);
      setTotalPages(Math.max(1, listRes.total_pages || 1));
      setTotalCount(listRes.count ?? 0);
      setStatus('loaded');
    } catch (err) {
      setError(err.message || 'Unable to load your saved history.');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadData(activeTab, page);
  }, [activeTab, page, loadData]);

  const handleTabChange = (nextTab) => {
    setSelectedDetail(null);
    setPage(1);
    setActiveTab(nextTab);
  };

  const handleViewRouteDetail = async (id) => {
    setDetailLoading(true);
    try {
      const res = await fetchRouteHistoryDetail(id);
      setSelectedDetail({ type: 'route', record: res.record });
    } catch (err) {
      setError(err.message || 'Unable to load route details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async (tab, id) => {
    setDeletingId(id);
    setError(null);
    try {
      if (tab === 'routes') {
        await deleteRouteHistory(id);
      } else if (tab === 'recommendations') {
        await deleteRecommendationHistory(id);
      } else {
        await deleteSimulationHistory(id);
      }
      if (selectedDetail?.record?.id === id) {
        setSelectedDetail(null);
      }
      const nextPage = records.length === 1 && page > 1 ? page - 1 : page;
      if (nextPage !== page) {
        setPage(nextPage);
      } else {
        await loadData(tab, nextPage);
      }
    } catch (err) {
      setError(err.message || 'Failed to delete history record.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
            Personal Dispatch Archive
          </p>
          <h2 className="mt-1 text-2xl font-bold text-white">
            Saved History · {user?.username}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Isolated per-user history stored in Neon PostgreSQL for routes, route
            recommendations, and What-If simulations.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex w-fit items-center justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-700"
        >
          Back to Dashboard
        </button>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="History counts">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Saved Route Evaluations</p>
          <p className="mt-1 text-2xl font-bold text-white">
            {summary?.counts?.routes ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Saved Recommendations</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300">
            {summary?.counts?.recommendations ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-400">Saved What-If Simulations</p>
          <p className="mt-1 text-2xl font-bold text-amber-300">
            {summary?.counts?.simulations ?? 0}
          </p>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="History categories">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabChange(tab.key)}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => loadData(activeTab, page)}
            disabled={status === 'loading'}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {status === 'loading' ? (
          <div className="py-10 text-center text-xs text-slate-400">
            Loading {TABS.find((t) => t.key === activeTab)?.label}...
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-8 text-center text-xs text-slate-400">
            <p className="font-semibold text-slate-200">No saved records yet</p>
            <p className="mt-1.5">
              Complete a route evaluation, recommendation, or What-If simulation on the
              dashboard to automatically save records here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {activeTab === 'routes' &&
              records.map((item) => {
                const riskAvg = item.weather_risk_summary?.average_risk_score;
                const confLevel = item.weather_confidence_summary?.overall_confidence_level;
                const confScore = item.weather_confidence_summary?.overall_confidence_score;
                const hotspotTotal = item.weather_risk_summary?.hotspots?.total_hotspots;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {item.origin} → {item.destination}
                        </span>
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] text-slate-300">
                          {item.load_profile}
                        </span>
                        {confLevel && (
                          <WeatherConfidenceBadge
                            confidenceLevel={confLevel}
                            confidenceScore={confScore}
                            compact
                          />
                        )}
                      </div>
                      <p className="text-slate-300">
                        {item.selected_route_name || item.selected_route_id || 'Corridor'} ·{' '}
                        {item.distance_miles !== null ? `${item.distance_miles} mi` : 'N/A'} ·{' '}
                        {item.duration_minutes !== null
                          ? formatDuration(item.duration_minutes)
                          : 'N/A'}
                        {riskAvg !== null && riskAvg !== undefined
                          ? ` · Avg Risk: ${riskAvg}/100`
                          : ''}
                        {hotspotTotal !== undefined ? ` · Hotspots: ${hotspotTotal}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Saved {formatEstimatedArrival(item.created_at) || item.created_at}
                        {item.departure_datetime
                          ? ` · Departure ${formatEstimatedArrival(item.departure_datetime)}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleViewRouteDetail(item.id)}
                        disabled={detailLoading}
                        className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-60"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete('routes', item.id)}
                        disabled={deletingId === item.id}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                      >
                        {deletingId === item.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </article>
                );
              })}

            {activeTab === 'recommendations' &&
              records.map((item) => {
                const statusStyle =
                  RECOMMENDATION_STATUS_STYLES[item.recommendation_status] ||
                  RECOMMENDATION_STATUS_STYLES.NO_RECOMMENDATION;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {item.origin && item.destination
                            ? `${item.origin} → ${item.destination}`
                            : item.recommended_route_name || item.recommended_route_id || 'Route Evaluation'}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusStyle.badge}`}
                        >
                          {item.recommendation_status}
                        </span>
                        <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-300">
                          {item.load_profile}
                        </span>
                      </div>
                      <p className="text-slate-300">
                        Recommended:{' '}
                        <span className="font-medium text-white">
                          {item.recommended_route_name || item.recommended_route_id || 'None'}
                        </span>
                        {item.average_risk_score !== null && item.average_risk_score !== undefined
                          ? ` · Avg Risk: ${item.average_risk_score}/100`
                          : ''}
                        {' · '}Severe: {item.exposure_summary?.severe_exposure_miles ?? 0} mi · High:{' '}
                        {item.exposure_summary?.high_exposure_miles ?? 0} mi
                      </p>
                      {item.explanation && (
                        <p className="text-slate-400">{item.explanation}</p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Saved {formatEstimatedArrival(item.created_at) || item.created_at}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDelete('recommendations', item.id)}
                        disabled={deletingId === item.id}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                      >
                        {deletingId === item.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </article>
                );
              })}

            {activeTab === 'simulations' &&
              records.map((item) => {
                const outcome = item.comparison_outcome?.outcome_label || 'UNCHANGED';
                const badgeClass =
                  SIMULATION_OUTCOME_STYLES[outcome] || SIMULATION_OUTCOME_STYLES.UNCHANGED;
                const delta = item.comparison_outcome?.risk_score_change;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {item.simulation_name}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                        >
                          {outcome}
                        </span>
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                          {item.simulation_type}
                        </span>
                      </div>
                      <p className="text-slate-300">
                        {item.origin && item.destination
                          ? `${item.origin} → ${item.destination} · `
                          : ''}
                        Profile: {item.load_profile} · Delay: +{item.departure_delay_hours}h
                        {delta !== null && delta !== undefined
                          ? ` · Risk Delta: ${delta > 0 ? `+${delta}` : delta} pts`
                          : ''}
                        {item.comparison_outcome?.preferred_route_changed
                          ? ' · Preferred Route Changed'
                          : ''}
                      </p>
                      {item.comparison_outcome?.explanation && (
                        <p className="text-slate-400">{item.comparison_outcome.explanation}</p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Saved {formatEstimatedArrival(item.created_at) || item.created_at}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDetail({ type: 'simulation', record: item })
                        }
                        className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 font-semibold text-sky-300 hover:bg-sky-500/20"
                      >
                        View Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete('simulations', item.id)}
                        disabled={deletingId === item.id}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                      >
                        {deletingId === item.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </article>
                );
              })}
          </div>
        )}

        {selectedDetail && (
          <div
            className="space-y-3 rounded-xl border border-sky-500/40 bg-slate-950/90 p-5 text-xs"
            aria-label="History record details"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-sky-300">
                {selectedDetail.type === 'route'
                  ? `Route History #${selectedDetail.record.id}: ${selectedDetail.record.origin} → ${selectedDetail.record.destination}`
                  : `Simulation #${selectedDetail.record.id}: ${selectedDetail.record.simulation_name}`}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="text-slate-400 hover:text-white"
              >
                Close ✕
              </button>
            </div>

            {selectedDetail.type === 'route' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="font-semibold text-white">Evaluated Routes</p>
                  <ul className="mt-1.5 space-y-1 text-slate-300">
                    {(selectedDetail.record.route_summary?.routes || []).map((r) => (
                      <li key={r.route_id}>
                        • {r.route_name} ({r.route_id}): {r.distance_miles} mi ·{' '}
                        {formatDuration(r.duration_minutes)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="font-semibold text-white">Risk & Confidence Summary</p>
                  <p className="mt-1.5 text-slate-300">
                    Average Risk:{' '}
                    {selectedDetail.record.weather_risk_summary?.average_risk_score ?? 'N/A'} ·
                    Highest Risk:{' '}
                    {selectedDetail.record.weather_risk_summary?.highest_risk_score ?? 'N/A'}
                  </p>
                  <p className="mt-1 text-slate-300">
                    Confidence:{' '}
                    {selectedDetail.record.weather_confidence_summary?.overall_confidence_level ||
                      'N/A'}{' '}
                    (
                    {selectedDetail.record.weather_confidence_summary?.overall_confidence_score ??
                      'N/A'}
                    )
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="font-semibold text-white">Baseline vs Simulated</p>
                  <p className="mt-1.5 text-slate-300">
                    Baseline Preferred:{' '}
                    {selectedDetail.record.baseline_summary?.recommended_route_id || 'None'} (
                    {selectedDetail.record.baseline_summary?.recommendation_status})
                  </p>
                  <p className="mt-1 text-slate-300">
                    Simulated Preferred:{' '}
                    {selectedDetail.record.simulated_summary?.recommended_route_id || 'None'} (
                    {selectedDetail.record.simulated_summary?.recommendation_status})
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <p className="font-semibold text-white">Applied Weather Overrides</p>
                  {Object.keys(selectedDetail.record.weather_overrides || {}).length === 0 ? (
                    <p className="mt-1.5 text-slate-400">No weather factor overrides applied.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-slate-300">
                      {Object.entries(selectedDetail.record.weather_overrides).map(([k, v]) => (
                        <li key={k}>
                          • {v?.label || k}: {v?.value} {v?.unit || ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
          <span>
            Showing page {page} of {totalPages} ({totalCount} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || status === 'loading'}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || status === 'loading'}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
