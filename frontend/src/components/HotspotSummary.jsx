/**
 * Summarizes concentrated HIGH and SEVERE weather-risk hotspots for the active route.
 */
export default function HotspotSummary({ hotspotSummary, modeLabel }) {
  if (!hotspotSummary) {
    return null;
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">
          Hotspot Summary · {modeLabel}
        </p>
        <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[10px] text-slate-300">
          Grouping Threshold: ≤ {hotspotSummary.grouping_threshold_miles} mi
        </span>
      </div>

      <p className="text-slate-200">{hotspotSummary.summary_text}</p>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5">
          <p className="text-[10px] text-slate-400">Total Hotspots</p>
          <p className="mt-0.5 font-semibold text-white">{hotspotSummary.total_hotspots}</p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5">
          <p className="text-[10px] text-slate-400">Severe Hotspots</p>
          <p className="mt-0.5 font-semibold text-red-300">{hotspotSummary.severe_hotspot_count}</p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5">
          <p className="text-[10px] text-slate-400">High Hotspots</p>
          <p className="mt-0.5 font-semibold text-orange-300">{hotspotSummary.high_hotspot_count}</p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-900/75 p-2.5">
          <p className="text-[10px] text-slate-400">Unknown Checkpoints</p>
          <p className="mt-0.5 font-semibold text-slate-300">
            {hotspotSummary.unknown_checkpoint_count}
          </p>
        </div>
      </div>

      <p className="text-[10px] leading-relaxed text-slate-400">{hotspotSummary.disclaimer}</p>
    </div>
  );
}
