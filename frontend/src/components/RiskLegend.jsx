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
      className="space-y-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs"
      aria-label="Map risk legend"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="font-semibold text-slate-700">Checkpoint Risk Legend:</span>
        {LEGEND_ITEMS.map((item) => (
          <span key={item.key} className="inline-flex items-center gap-1.5 text-slate-700">
            <span
              className="h-3 w-3 rounded-full border border-slate-900/20"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </span>
        ))}
        {hotspotsActive && (
          <span className="inline-flex items-center gap-2 text-slate-700">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-white bg-orange-600 text-[9px] font-bold text-white shadow-xs">
              H
            </span>
            High Hotspot
            <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-white bg-red-600 text-[9px] font-bold text-white shadow-xs">
              S
            </span>
            Severe Hotspot
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-slate-600 sm:ml-auto">
          <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
            O
          </span>
          Origin
          <span className="ml-2 inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
            D
          </span>
          Destination
        </span>
      </div>

      {heatmapActive && (
        <p className="border-t border-slate-200 pt-1.5 text-[11px] text-slate-600">
          <span className="font-semibold text-slate-800">Heatmap Notice:</span> Translucent
          corridor bands interpolate intensity between adjacent valid checkpoints only (not live
          radar or continuous measurements; unknown segments are never interpolated).
        </p>
      )}
    </div>
  );
}
