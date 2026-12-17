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
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
      aria-label="0 to 48 hour forecast slider"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              0–48 Hour Forecast Explorer &amp; Weather Heatmap
            </p>
            {isLoaded && (
              <span
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                  viewMode === 'exploratory'
                    ? 'border-blue-200 bg-blue-50 text-blue-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {viewMode === 'exploratory'
                  ? `Exploratory Forecast (+${selectedHourOffset}h)`
                  : 'Original ETA-Based Assessment'}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Explore hourly Open-Meteo conditions and checkpoint risk for{' '}
            <span className="font-semibold text-slate-900">{routeName}</span> ({loadProfile})
            without altering original ETA assessments or route recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isLoaded && (
            <div
              className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs"
              role="group"
              aria-label="Map and checkpoint view mode"
            >
              <button
                type="button"
                onClick={() => onViewModeChange('exploratory')}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'exploratory'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                0–48h Forecast
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('eta')}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  viewMode === 'eta'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-700 hover:bg-white'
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
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              heatmapEnabled && isLoaded && viewMode === 'exploratory'
                ? 'border-blue-700 bg-blue-50 text-blue-800 hover:bg-blue-100'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {heatmapEnabled ? 'Hide Heatmap' : 'Show Heatmap'}
          </button>

          <button
            type="button"
            onClick={onLoadForecast}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {isLoading && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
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
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
        >
          <span className="font-semibold">0–48h forecast error:</span> {error}
        </div>
      )}

      <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <span className="text-slate-600">Selected Forecast Time: </span>
            <span className="font-semibold text-slate-900">
              {formattedSelectedTime ||
                (isLoaded ? 'Unavailable for this hour' : 'Load forecast window to explore')}
            </span>
            <span className="ml-2 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-blue-800">
              +{selectedHourOffset}h ahead
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onHourChange(Math.max(0, selectedHourOffset - 1))}
              disabled={controlsDisabled || selectedHourOffset <= 0}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Prev Hour
            </button>
            <button
              type="button"
              onClick={() => onHourChange(Math.min(horizonHours, selectedHourOffset + 1))}
              disabled={controlsDisabled || selectedHourOffset >= horizonHours}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next Hour →
            </button>
            <button
              type="button"
              onClick={() => onHourChange(0)}
              disabled={controlsDisabled || selectedHourOffset === 0}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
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
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          />

          <div className="flex justify-between font-mono text-[11px] tabular-nums text-slate-500">
            {TIMELINE_TICKS.filter((t) => t <= horizonHours).map((tick) => (
              <button
                key={tick}
                type="button"
                disabled={controlsDisabled}
                onClick={() => onHourChange(tick)}
                className={`rounded px-1 py-0.5 transition-colors hover:text-blue-700 disabled:cursor-not-allowed ${
                  selectedHourOffset === tick ? 'font-bold text-blue-700' : ''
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
