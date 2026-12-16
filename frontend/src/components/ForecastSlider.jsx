import { formatEstimatedArrival } from '../utils/formatters';

const TIMELINE_TICKS = [0, 12, 24, 36, 48];

export default function ForecastSlider({
  routeName,
  horizonHours = 48,
  selectedHourOffset,
  onHourChange,
  selectedForecastTime,
  isLoaded,
  isLoading,
  error,
  viewMode,
  onViewModeChange,
  heatmapEnabled,
  onToggleHeatmap,
  onLoadForecast,
  loadProfile,
}) {
  const controlsDisabled = !isLoaded || isLoading;
  const formattedSelectedTime = selectedForecastTime
    ? formatEstimatedArrival(selectedForecastTime)
    : null;

  return (
    <section
      className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
      aria-label="0 to 48 hour forecast slider"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              0–48 Hour Forecast Explorer &amp; Weather Heatmap
            </p>
            {isLoaded && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                  viewMode === 'exploratory'
                    ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {viewMode === 'exploratory'
                  ? `Exploratory Forecast (+${selectedHourOffset}h)`
                  : 'Original ETA-Based Assessment'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Explore hourly Open-Meteo conditions and checkpoint risk for{' '}
            <span className="font-medium text-slate-200">{routeName}</span> ({loadProfile})
            without altering original ETA assessments or route recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLoaded && (
            <div
              className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs"
              role="group"
              aria-label="Map and checkpoint view mode"
            >
              <button
                type="button"
                onClick={() => onViewModeChange('exploratory')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  viewMode === 'exploratory'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                0–48h Forecast
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('eta')}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  viewMode === 'eta'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                ETA-Based
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleHeatmap}
            disabled={!isLoaded || viewMode !== 'exploratory'}
            aria-pressed={heatmapEnabled && isLoaded && viewMode === 'exploratory'}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              heatmapEnabled && isLoaded && viewMode === 'exploratory'
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            {heatmapEnabled ? 'Hide Heatmap' : 'Show Heatmap'}
          </button>

          <button
            type="button"
            onClick={onLoadForecast}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950 border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {isLoading
                ? 'Loading 0–48h Forecast...'
                : isLoaded
                  ? 'Reload 0–48h Window'
                  : 'Load 0–48h Forecast & Heatmap'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
        >
          <span className="font-semibold">0–48h forecast error:</span> {error}
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <span className="text-slate-400">Selected Forecast Time: </span>
            <span className="font-semibold text-white">
              {formattedSelectedTime || (isLoaded ? 'Unavailable for this hour' : 'Load forecast window to explore')}
            </span>
            <span className="ml-2 rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-sky-300">
              +{selectedHourOffset}h ahead
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onHourChange(Math.max(0, selectedHourOffset - 1))}
              disabled={controlsDisabled || selectedHourOffset <= 0}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Prev Hour
            </button>
            <button
              type="button"
              onClick={() => onHourChange(Math.min(horizonHours, selectedHourOffset + 1))}
              disabled={controlsDisabled || selectedHourOffset >= horizonHours}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next Hour →
            </button>
            <button
              type="button"
              onClick={() => onHourChange(0)}
              disabled={controlsDisabled || selectedHourOffset === 0}
              className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reset (0h)
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={horizonHours}
            step={1}
            value={selectedHourOffset}
            onChange={(e) => onHourChange(Number(e.target.value))}
            disabled={controlsDisabled}
            aria-label="Forecast hour offset (0 to 48 hours ahead)"
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
          />

          <div className="flex justify-between text-[11px] font-mono text-slate-400">
            {TIMELINE_TICKS.filter((t) => t <= horizonHours).map((tick) => (
              <button
                key={tick}
                type="button"
                disabled={controlsDisabled}
                onClick={() => onHourChange(tick)}
                className={`rounded px-1 py-0.5 transition hover:text-sky-300 disabled:cursor-not-allowed ${
                  selectedHourOffset === tick ? 'font-bold text-sky-300' : ''
                }`}
              >
                {tick === 0 ? '0h (Now)' : `${tick}h`}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
