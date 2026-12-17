import { useCallback, useEffect, useRef, useState } from 'react';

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

function DeleteControls({
  itemId,
  confirmDeleteId,
  deletingId,
  onRequestConfirm,
  onCancelConfirm,
  onConfirmDelete,
}) {
  if (confirmDeleteId === itemId) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onConfirmDelete}
          disabled={deletingId === itemId}
          className="rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-60"
        >
          {deletingId === itemId ? 'Deleting...' : 'Confirm Delete'}
        </button>
        <button
          type="button"
          onClick={onCancelConfirm}
          disabled={deletingId === itemId}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onRequestConfirm(itemId)}
      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
    >
      Delete
    </button>
  );
}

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
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadRequestIdRef = useRef(0);
  const detailRequestIdRef = useRef(0);

  const loadData = useCallback(async (tab, pageNum) => {
    const reqId = ++loadRequestIdRef.current;
    setStatus('loading');
    setError(null);
    setConfirmDeleteId(null);
    try {
      const [summaryRes, listRes] = await Promise.all([
        fetchHistorySummary(),
        tab === 'routes'
          ? fetchRouteHistory({ page: pageNum, pageSize: 10 })
          : tab === 'recommendations'
            ? fetchRecommendationHistory({ page: pageNum, pageSize: 10 })
            : fetchSimulationHistory({ page: pageNum, pageSize: 10 }),
      ]);
      if (reqId !== loadRequestIdRef.current) {
        return;
      }
      setSummary(summaryRes);
      setRecords(listRes.results || []);
      setTotalPages(Math.max(1, listRes.total_pages || 1));
      setTotalCount(listRes.count ?? 0);
      setStatus('loaded');
    } catch (err) {
      if (reqId !== loadRequestIdRef.current) {
        return;
      }
      setError(err.message || 'Unable to load your saved history.');
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    loadData(activeTab, page);
  }, [activeTab, page, loadData]);

  const handleTabChange = (nextTab) => {
    setSelectedDetail(null);
    setConfirmDeleteId(null);
    setPage(1);
    setActiveTab(nextTab);
  };

  const handleViewRouteDetail = async (id) => {
    const reqId = ++detailRequestIdRef.current;
    setDetailLoading(true);
    try {
      const res = await fetchRouteHistoryDetail(id);
      if (reqId !== detailRequestIdRef.current) {
        return;
      }
      setSelectedDetail({ type: 'route', record: res.record });
    } catch (err) {
      if (reqId !== detailRequestIdRef.current) {
        return;
      }
      setError(err.message || 'Unable to load route details.');
    } finally {
      if (reqId === detailRequestIdRef.current) {
        setDetailLoading(false);
      }
    }
  };

  const handleDelete = async (tab, id) => {
    if (deletingId) {
      return;
    }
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
      setConfirmDeleteId(null);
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
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Dispatcher Record Archive
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900">
            Saved History · {user?.username}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            User-isolated operational logs persisted in PostgreSQL across route evaluations,
            recommendations, and What-If simulations.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex w-fit items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
        >
          Back to Route Planner
        </button>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="History counts">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Saved Route Evaluations</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {summary?.counts?.routes ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Saved Recommendations</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {summary?.counts?.recommendations ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-slate-500">Saved What-If Simulations</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {summary?.counts?.simulations ?? 0}
          </p>
        </div>
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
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
                  className={`rounded-md border px-3.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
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
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Refresh
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {status === 'loading' ? (
          <div role="status" className="flex items-center justify-center gap-2 py-10 text-xs text-slate-600">
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent"
              aria-hidden="true"
            />
            <span>Loading {TABS.find((t) => t.key === activeTab)?.label}...</span>
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-600">
            <p className="font-semibold text-slate-900">No saved records yet</p>
            <p className="mt-1">
              Complete a route evaluation, recommendation, or What-If simulation on the
              Route Planner to automatically log records here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-md border border-slate-200">
            {activeTab === 'routes' &&
              records.map((item) => {
                const riskAvg = item.weather_risk_summary?.average_risk_score;
                const confLevel = item.weather_confidence_summary?.overall_confidence_level;
                const confScore = item.weather_confidence_summary?.overall_confidence_score;
                const hotspotTotal = item.weather_risk_summary?.hotspots?.total_hotspots;
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 bg-white p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.origin} → {item.destination}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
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
                      <p className="text-slate-700">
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
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-blue-700 hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60"
                      >
                        View Details
                      </button>
                      <DeleteControls
                        itemId={item.id}
                        confirmDeleteId={confirmDeleteId}
                        deletingId={deletingId}
                        onRequestConfirm={setConfirmDeleteId}
                        onCancelConfirm={() => setConfirmDeleteId(null)}
                        onConfirmDelete={() => handleDelete('routes', item.id)}
                      />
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
                    className="flex flex-col justify-between gap-3 bg-white p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.origin && item.destination
                            ? `${item.origin} → ${item.destination}`
                            : item.recommended_route_name || item.recommended_route_id || 'Route Evaluation'}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusStyle.badge}`}
                        >
                          {item.recommendation_status}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {item.load_profile}
                        </span>
                      </div>
                      <p className="text-slate-700">
                        Recommended:{' '}
                        <span className="font-semibold text-slate-900">
                          {item.recommended_route_name || item.recommended_route_id || 'None'}
                        </span>
                        {item.average_risk_score !== null && item.average_risk_score !== undefined
                          ? ` · Avg Risk: ${item.average_risk_score}/100`
                          : ''}
                        {' · '}Severe: {item.exposure_summary?.severe_exposure_miles ?? 0} mi · High:{' '}
                        {item.exposure_summary?.high_exposure_miles ?? 0} mi
                      </p>
                      {item.explanation && (
                        <p className="text-slate-600">{item.explanation}</p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Saved {formatEstimatedArrival(item.created_at) || item.created_at}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <DeleteControls
                        itemId={item.id}
                        confirmDeleteId={confirmDeleteId}
                        deletingId={deletingId}
                        onRequestConfirm={setConfirmDeleteId}
                        onCancelConfirm={() => setConfirmDeleteId(null)}
                        onConfirmDelete={() => handleDelete('recommendations', item.id)}
                      />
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
                    className="flex flex-col justify-between gap-3 bg-white p-4 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.simulation_name}
                        </span>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                        >
                          {outcome}
                        </span>
                        <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {item.simulation_type}
                        </span>
                      </div>
                      <p className="text-slate-700">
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
                        <p className="text-slate-600">{item.comparison_outcome.explanation}</p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Saved {formatEstimatedArrival(item.created_at) || item.created_at}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDetail({ type: 'simulation', record: item })
                        }
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                      >
                        View Details
                      </button>
                      <DeleteControls
                        itemId={item.id}
                        confirmDeleteId={confirmDeleteId}
                        deletingId={deletingId}
                        onRequestConfirm={setConfirmDeleteId}
                        onCancelConfirm={() => setConfirmDeleteId(null)}
                        onConfirmDelete={() => handleDelete('simulations', item.id)}
                      />
                    </div>
                  </article>
                );
              })}
          </div>
        )}

        {selectedDetail && (
          <div
            className="space-y-3 rounded-md border border-blue-200 bg-slate-50 p-5 text-xs"
            aria-label="History record details"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {selectedDetail.type === 'route'
                  ? `Route History #${selectedDetail.record.id}: ${selectedDetail.record.origin} → ${selectedDetail.record.destination}`
                  : `Simulation #${selectedDetail.record.id}: ${selectedDetail.record.simulation_name}`}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="rounded px-2 py-1 font-medium text-slate-600 hover:bg-slate-200 hover:text-slate-900"
              >
                Close
              </button>
            </div>

            {selectedDetail.type === 'route' ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-slate-900">Evaluated Routes</p>
                  <ul className="mt-1.5 space-y-1 text-slate-700">
                    {(selectedDetail.record.route_summary?.routes || []).map((r) => (
                      <li key={r.route_id}>
                        • {r.route_name} ({r.route_id}): {r.distance_miles} mi ·{' '}
                        {formatDuration(r.duration_minutes)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-slate-900">Risk &amp; Confidence Summary</p>
                  <p className="mt-1.5 text-slate-700">
                    Average Risk:{' '}
                    {selectedDetail.record.weather_risk_summary?.average_risk_score ?? 'N/A'} ·
                    Highest Risk:{' '}
                    {selectedDetail.record.weather_risk_summary?.highest_risk_score ?? 'N/A'}
                  </p>
                  <p className="mt-1 text-slate-700">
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
                <div className="rounded-md border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-slate-900">Baseline vs Simulated</p>
                  <p className="mt-1.5 text-slate-700">
                    Baseline Preferred:{' '}
                    {selectedDetail.record.baseline_summary?.recommended_route_id || 'None'} (
                    {selectedDetail.record.baseline_summary?.recommendation_status})
                  </p>
                  <p className="mt-1 text-slate-700">
                    Simulated Preferred:{' '}
                    {selectedDetail.record.simulated_summary?.recommended_route_id || 'None'} (
                    {selectedDetail.record.simulated_summary?.recommendation_status})
                  </p>
                </div>
                <div className="rounded-md border border-slate-200 bg-white p-3.5">
                  <p className="font-semibold text-slate-900">Applied Weather Overrides</p>
                  {Object.keys(selectedDetail.record.weather_overrides || {}).length === 0 ? (
                    <p className="mt-1.5 text-slate-500">No weather factor overrides applied.</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1 text-slate-700">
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600">
          <span>
            Showing page {page} of {totalPages} ({totalCount} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || status === 'loading'}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || status === 'loading'}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
