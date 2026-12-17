import { useState } from 'react';

import { getConfidenceStyle } from '../utils/intelligenceUtils';
import WeatherConfidenceBadge from './WeatherConfidenceBadge';

/**
 * Displays route-level and per-checkpoint weather-data confidence independently from risk severity.
 */
export default function WeatherConfidencePanel({ confidence, modeLabel }) {
  const [showPerCheckpoint, setShowPerCheckpoint] = useState(false);

  if (!confidence) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        <p className="font-semibold text-slate-800">Weather Data Confidence</p>
        <p className="mt-1">
          Load weather checkpoints or run a risk evaluation to inspect forecast completeness,
          timestamp alignment, and data reliability.
        </p>
      </div>
    );
  }

  const level = confidence.overall_confidence_level || 'UNAVAILABLE';
  const style = getConfidenceStyle(level);
  const checkpoints = confidence.checkpoints || [];

  return (
    <div
      className={`space-y-3 rounded-lg border p-4 text-xs ${style.panel}`}
      aria-label="Weather data confidence assessment"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-800">
            Weather Data Confidence · {modeLabel}
          </p>
          <p className="mt-1 text-slate-700">{confidence.data_quality_summary}</p>
        </div>

        <WeatherConfidenceBadge
          confidenceLevel={level}
          confidenceScore={confidence.overall_confidence_score}
        />
      </div>

      {confidence.insufficient_data && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800"
        >
          Insufficient weather information: {confidence.unavailable_checkpoint_count} unavailable
          and {confidence.low_confidence_count} low-confidence checkpoint(s). Do not assume missing
          forecasts represent safe conditions.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Usable Checkpoints</p>
          <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
            {confidence.usable_checkpoint_count} / {confidence.total_checkpoints} (
            {confidence.usable_coverage_percentage}%)
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">High Confidence</p>
          <p className="mt-0.5 font-semibold tabular-nums text-blue-800">
            {confidence.high_confidence_count}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Moderate / Low</p>
          <p className="mt-0.5 font-semibold tabular-nums text-slate-800">
            {confidence.moderate_confidence_count} / {confidence.low_confidence_count}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Unavailable</p>
          <p className="mt-0.5 font-semibold tabular-nums text-red-700">
            {confidence.unavailable_checkpoint_count}
          </p>
        </div>
      </div>

      {confidence.top_reduction_reasons?.length > 0 && (
        <div className="space-y-1 rounded-md border border-slate-200 bg-white p-3">
          <p className="text-[11px] font-semibold text-slate-800">
            Factors Affecting Weather Confidence
          </p>
          <ul className="space-y-0.5 text-[11px] text-slate-600">
            {confidence.top_reduction_reasons.map((reason, idx) => (
              <li key={idx}>• {reason}</li>
            ))}
          </ul>
        </div>
      )}

      {checkpoints.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowPerCheckpoint((v) => !v)}
            className="text-[11px] font-semibold text-blue-700 hover:text-blue-800 hover:underline"
          >
            {showPerCheckpoint
              ? 'Hide Per-Checkpoint Confidence Breakdown'
              : `Show Per-Checkpoint Confidence Breakdown (${checkpoints.length})`}
          </button>

          {showPerCheckpoint && (
            <div className="grid gap-2 sm:grid-cols-2">
              {checkpoints.map((cp) => (
                <div
                  key={cp.checkpoint_id}
                  className="rounded-md border border-slate-200 bg-white p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-slate-900">
                      Checkpoint #{cp.checkpoint_order}
                    </span>
                    <WeatherConfidenceBadge
                      confidenceLevel={cp.confidence_level}
                      confidenceScore={cp.confidence_score}
                      compact
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">{cp.explanation}</p>
                  <p className="mt-0.5 text-[10px] tabular-nums text-slate-500">
                    Freshness: {cp.components?.freshness?.status || 'UNKNOWN'} · Completeness:{' '}
                    {cp.components?.completeness?.present_count ?? 0}/
                    {cp.components?.completeness?.expected_count ?? 0}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-[10px] leading-relaxed text-slate-500">{confidence.disclaimer}</p>
    </div>
  );
}
