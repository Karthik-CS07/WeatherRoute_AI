import { RISK_MARKER_COLORS } from '../utils/mapGeometry';

const LEGEND_ITEMS = [
  { key: 'LOW', label: 'Low (0–24)', color: RISK_MARKER_COLORS.LOW.fill },
  { key: 'MODERATE', label: 'Moderate (25–49)', color: RISK_MARKER_COLORS.MODERATE.fill },
  { key: 'HIGH', label: 'High (50–74)', color: RISK_MARKER_COLORS.HIGH.fill },
  { key: 'SEVERE', label: 'Severe (75–100)', color: RISK_MARKER_COLORS.SEVERE.fill },
  { key: 'UNKNOWN', label: 'Unknown / Unassessed', color: RISK_MARKER_COLORS.UNKNOWN.fill },
];

export default function RiskLegend({ heatmapActive = false, hotspotsActive = false }) {
  return (
    <div
      className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2.5 text-xs"
      aria-label="Map risk legend"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-semibold text-slate-300">Checkpoint Risk Legend:</span>
        {LEGEND_ITEMS.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-1.5 text-slate-300">
            <span
              className="h-3 w-3 rounded-full border border-white/20"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </span>
        ))}
        {hotspotsActive && (
          <span className="inline-flex items-center gap-2 text-slate-300">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-orange-200 bg-orange-600 text-[9px] font-bold text-white">
              H
            </span>
            High Hotspot
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-red-200 bg-red-600 text-[9px] font-bold text-white">
              S
            </span>
            Severe Hotspot
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-slate-400 sm:ml-auto">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-bold text-slate-950">
            O
          </span>
          Origin
          <span className="ml-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
            D
          </span>
          Destination
        </span>
      </div>

      {heatmapActive && (
        <p className="border-t border-slate-800/80 pt-1.5 text-[11px] text-slate-400">
          <span className="font-medium text-slate-300">Heatmap Notice:</span> Translucent
          bands interpolate intensity between adjacent valid checkpoints only (not live
          radar or continuous measurements; unknown segments are never interpolated).
        </p>
      )}
    </div>
  );
}
