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
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      aria-label="Smart Departure Time Advisor"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Smart Departure Time Advisor
            </p>
            {scenarioViewActive && selectedScenario && (
              <span className="rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-sky-300">
                Map Showing: {selectedScenario.display_label}
              </span>
            )}
          </div>
          <h3 className="text-lg font-semibold text-white">
            Compare Departure Times to Reduce Weather Exposure
          </h3>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
            <span>
              Base Departure:{' '}
              <strong className="text-slate-200">
                {departureDatetime
                  ? formatEstimatedArrival(departureDatetime)
                  : 'Not set (enter departure date & time above)'}
              </strong>
            </span>
            <span>
              Load Profile: <code className="text-slate-200">{loadProfile}</code>
            </span>
            <span>
              Offsets:{' '}
              <span className="text-slate-200">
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
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              Return to ETA-Based View
            </button>
          )}
          <button
            type="button"
            onClick={onEvaluate}
            disabled={status === 'loading'}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === 'loading' && (
              <span
                className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950 border-t-transparent"
                aria-hidden="true"
              />
            )}
            <span>
              {status === 'loading'
                ? 'Evaluating Departure Times...'
                : status === 'loaded'
                  ? 'Re-evaluate Departure Times'
                  : 'Evaluate Departure Times'}
            </span>
          </button>
        </div>
      </div>

      {status === 'loading' && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300"
        >
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-sky-400 border-t-transparent"
            aria-hidden="true"
          />
          <span>
            Calculating checkpoint arrival times and Open-Meteo risk exposure across{' '}
            {offsetsToShow.length} departure scenarios...
          </span>
        </div>
      )}

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Departure evaluation failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={onEvaluate}
            className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-1.5 font-medium text-rose-100 hover:bg-rose-900/60"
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

          <div className="space-y-2">
            <h4 className="text-sm font-semibold text-white">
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
