/**
 * Summarizes concentrated HIGH and SEVERE weather-risk hotspots for the active route.
 */
export default function HotspotSummary({ hotspotSummary, modeLabel }) {
  if (!hotspotSummary) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-700">
          Hotspot Summary · {modeLabel}
        </p>
        <span className="rounded border border-slate-200 bg-white px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
          Grouping Threshold: ≤ {hotspotSummary.grouping_threshold_miles} mi
        </span>
      </div>

      <p className="text-slate-700">{hotspotSummary.summary_text}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Total Hotspots</p>
          <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
            {hotspotSummary.total_hotspots}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Severe Hotspots</p>
          <p className="mt-0.5 font-semibold tabular-nums text-red-700">
            {hotspotSummary.severe_hotspot_count}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">High Hotspots</p>
          <p className="mt-0.5 font-semibold tabular-nums text-orange-700">
            {hotspotSummary.high_hotspot_count}
          </p>
        </div>
        <div className="rounded-md border border-slate-200 bg-white p-2.5">
          <p className="text-[10px] font-medium text-slate-500">Unknown Checkpoints</p>
          <p className="mt-0.5 font-semibold tabular-nums text-slate-700">
            {hotspotSummary.unknown_checkpoint_count}
          </p>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-slate-500">{hotspotSummary.disclaimer}</p>
    </div>
  );
}
