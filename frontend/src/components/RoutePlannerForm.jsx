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
      className="rounded-lg border border-slate-200 bg-white p-6 shadow-xs"
      aria-label="Route planner"
    >
      <div className="mb-5 border-b border-slate-100 pb-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Corridor Planning
        </p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
          Generate Alternative Driving Routes
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Enter an origin, destination, and optional departure time to retrieve up to three
          genuine driving routes.
        </p>
      </div>

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="route-origin"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Origin Location <span className="text-red-600">*</span>
            </label>
            <input
              id="route-origin"
              name="origin"
              type="text"
              value={origin}
              onChange={(e) => onOriginChange(e.target.value)}
              placeholder="e.g. Dallas, Texas"
              disabled={isLoading}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="route-destination"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Destination Location <span className="text-red-600">*</span>
            </label>
            <input
              id="route-destination"
              name="destination"
              type="text"
              value={destination}
              onChange={(e) => onDestinationChange(e.target.value)}
              placeholder="e.g. Houston, Texas"
              disabled={isLoading}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="route-departure"
              className="mb-1.5 block text-xs font-medium text-slate-700"
            >
              Departure Date &amp; Time <span className="text-slate-400">(Optional)</span>
            </label>
            <input
              id="route-departure"
              name="departure_datetime"
              type="datetime-local"
              value={departureInput}
              onChange={(e) => onDepartureChange(e.target.value)}
              disabled={isLoading}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>
        </div>

        {validationError && (
          <div
            role="alert"
            className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900"
          >
            {validationError}
          </div>
        )}

        {apiError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
          >
            <span className="font-semibold">Route generation failed:</span> {apiError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2 text-sm font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading && (
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>{isLoading ? 'Generating Routes...' : 'Generate Routes'}</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clear
          </button>
        </div>
      </form>
    </section>
  );
}
