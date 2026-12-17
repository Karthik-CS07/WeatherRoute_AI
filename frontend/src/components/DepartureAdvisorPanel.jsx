import DepartureComparison from './DepartureComparison';
import DepartureScenarioCard from './DepartureScenarioCard';
import {
  DEFAULT_DEPARTURE_OFFSETS,
  formatDepartureOffset,
  getSelectedScenario,
} from '../utils/departureUtils';
import { formatEstimatedArrival } from '../utils/formatters';

export default function DepartureAdvisorPanel({
  routes,
  departureDatetime,
  loadProfile,
  advisorState,
  activeRouteId,
  onEvaluate,
  onSelectScenario,
  onExitScenarioView,
  onSelectRoute,
}) {
  if (!routes || routes.length === 0) {
    return null;
  }

  const {
    status,
    data,
    error,
    selectedScenarioId,
    scenarioViewActive,
  } = advisorState;

  const selectedScenario = getSelectedScenario(data, selectedScenarioId);
  const offsetsToShow = data?.scenario_offsets || DEFAULT_DEPARTURE_OFFSETS;

  return (
    <section
      className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="Smart Departure Time Advisor"
    >
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Smart Departure Time Advisor
            </p>
            {scenarioViewActive && selectedScenario && (
              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                Map Showing: {selectedScenario.display_label}
              </span>
            )}
          </div>
          <h3 className="text-lg font-semibold text-slate-900">
            Compare Departure Times to Reduce Weather Exposure
          </h3>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span>
              Base Departure:{' '}
              <strong className="text-slate-900">
                {departureDatetime
                  ? formatEstimatedArrival(departureDatetime)
                  : 'Not set (enter departure date & time above)'}
              </strong>
            </span>
            <span>
              Load Profile:{' '}
              <code className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-slate-800">
                {loadProfile}
              </code>
            </span>
            <span>
              Offsets:{' '}
              <span className="font-medium text-slate-800">
                {offsetsToShow.map(formatDepartureOffset).join(', ')}
              </span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scenarioViewActive && (
            <button
              type="button"
              onClick={onExitScenarioView}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Return to ETA-Based View
            </button>
          )}
          <button
            type="button"
            onClick={onEvaluate}
            disabled={status === 'loading'}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {status === 'loading' && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {status === 'loading'
                ? 'Evaluating Departures...'
                : status === 'loaded'
                  ? 'Re-analyze Departure Times'
                  : 'Analyze Best Departure Time'}
            </span>
          </button>
        </div>
      </div>

      {!departureDatetime && status === 'idle' && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          Add a departure date &amp; time above and generate routes to compare weather-risk
          outcomes across delayed departure scenarios.
        </p>
      )}

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-t-transparent"
            aria-hidden="true"
          />
          <span>
            Calculating checkpoint arrivals and comparing forecast weather across departure windows...
          </span>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Departure analysis failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onEvaluate}
            className="shrink-0 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data && (
        <div className="space-y-4">
          <DepartureComparison
            advisorData={data}
            selectedScenario={selectedScenario}
            activeRouteId={activeRouteId}
            onSelectRoute={onSelectRoute}
          />

          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Departure Scenarios ({data.scenarios?.length || 0})
            </h4>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {data.scenarios?.map((scenario) => (
                <DepartureScenarioCard
                  key={scenario.scenario_id}
                  scenario={scenario}
                  isSelected={
                    scenarioViewActive &&
                    selectedScenario?.scenario_id === scenario.scenario_id
                  }
                  onSelect={onSelectScenario}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
