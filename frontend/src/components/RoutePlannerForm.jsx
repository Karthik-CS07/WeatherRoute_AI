export default function RoutePlannerForm({
  origin,
  onOriginChange,
  destination,
  onDestinationChange,
  departureInput,
  onDepartureChange,
  validationError,
  apiError,
  isLoading,
  onSubmit,
  onReset,
}) {
  return (
    <section
      className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8"
      aria-label="Route planner"
    >
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
          Corridor Route Planning
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
          Generate Alternative Truck Routes
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Enter an origin, destination, and optional departure time to retrieve up to three
          genuine driving routes via the backend Mapbox integration.
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="route-origin"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Origin Location <span className="text-rose-400">*</span>
            </label>
            <input
              id="route-origin"
              name="origin"
              type="text"
              value={origin}
              onChange={(e) => onOriginChange(e.target.value)}
              placeholder="e.g. Dallas, Texas"
              disabled={isLoading}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="route-destination"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Destination Location <span className="text-rose-400">*</span>
            </label>
            <input
              id="route-destination"
              name="destination"
              type="text"
              value={destination}
              onChange={(e) => onDestinationChange(e.target.value)}
              placeholder="e.g. Houston, Texas"
              disabled={isLoading}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="route-departure"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Departure Date &amp; Time <span className="text-slate-500">(Optional)</span>
            </label>
            <input
              id="route-departure"
              name="departure_datetime"
              type="datetime-local"
              value={departureInput}
              onChange={(e) => onDepartureChange(e.target.value)}
              disabled={isLoading}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:opacity-60"
            />
          </div>
        </div>

        {validationError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
          >
            {validationError}
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <span className="font-semibold">Route generation failed:</span> {apiError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-slate-950 border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>{isLoading ? 'Generating Routes...' : 'Generate Routes'}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear
          </button>
        </div>
      </form>
    </section>
  );
}
