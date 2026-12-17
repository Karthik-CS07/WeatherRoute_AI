import {
  LOAD_PROFILES,
  SIMULATION_DELAY_OPTIONS,
  SIMULATION_OVERRIDE_FIELDS,
} from '../utils/constants';

export default function SimulationControls({
  simulationName,
  onSimulationNameChange,
  simulatedLoadProfile,
  onLoadProfileChange,
  departureDelayHours,
  onDepartureDelayChange,
  enabledOverrides,
  onToggleOverride,
  overrideValues,
  onOverrideValueChange,
  applyToAllCheckpoints,
  onApplyToAllChange,
  affectedCheckpointIds,
  onToggleCheckpointId,
  availableCheckpoints = [],
  validationError,
  isLoading,
  hasResult,
  onRunSimulation,
  onResetControls,
}) {
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label
            htmlFor="sim-name-input"
            className="mb-1.5 block font-semibold uppercase tracking-wide text-slate-600"
          >
            Simulation Name
          </label>
          <input
            id="sim-name-input"
            type="text"
            value={simulationName}
            onChange={(e) => onSimulationNameChange(e.target.value)}
            placeholder="e.g. Heavy Rain and Heavy Cargo"
            disabled={isLoading}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="sim-load-profile"
            className="mb-1.5 block font-semibold uppercase tracking-wide text-slate-600"
          >
            Simulated Load Profile
          </label>
          <select
            id="sim-load-profile"
            value={simulatedLoadProfile}
            onChange={(e) => onLoadProfileChange(e.target.value)}
            disabled={isLoading}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
          >
            {LOAD_PROFILES.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="sim-delay-select"
            className="mb-1.5 block font-semibold uppercase tracking-wide text-slate-600"
          >
            Simulated Departure Delay
          </label>
          <select
            id="sim-delay-select"
            value={departureDelayHours}
            onChange={(e) => onDepartureDelayChange(Number(e.target.value))}
            disabled={isLoading}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100"
          >
            {SIMULATION_DELAY_OPTIONS.map((hours) => (
              <option key={hours} value={hours}>
                {hours === 0
                  ? '0 hours (No Delay)'
                  : `+${hours} hour${hours > 1 ? 's' : ''} delay`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-slate-200 pt-4">
        <p className="font-semibold uppercase tracking-wide text-slate-700">
          Hypothetical Weather Factor Overrides (Labeled [SIMULATED])
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SIMULATION_OVERRIDE_FIELDS.map((field) => {
            const enabled = Boolean(enabledOverrides[field.key]);
            const value = overrideValues[field.key] ?? field.defaultValue;
            return (
              <div
                key={field.key}
                className={`rounded-md border p-3 transition-colors ${
                  enabled
                    ? 'border-blue-600 bg-white ring-1 ring-blue-600/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={isLoading}
                      onChange={() => onToggleOverride(field.key)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-700"
                    />
                    <span>
                      {field.label} ({field.unit})
                    </span>
                  </span>
                  {enabled && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-blue-700">
                      {value} {field.unit}
                    </span>
                  )}
                </label>

                {enabled && (
                  <div className="mt-2.5 flex items-center gap-2">
                    <input
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      disabled={isLoading}
                      aria-label={`${field.label} slider`}
                      onChange={(e) =>
                        onOverrideValueChange(field.key, e.target.value)
                      }
                      className="h-1.5 w-full cursor-pointer accent-blue-700"
                    />
                    <input
                      type="number"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      disabled={isLoading}
                      aria-label={`${field.label} value`}
                      onChange={(e) =>
                        onOverrideValueChange(field.key, e.target.value)
                      }
                      className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold uppercase tracking-wide text-slate-700">
            Weather Override Scope
          </span>
          <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onApplyToAllChange(true)}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                applyToAllCheckpoints
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Checkpoints
            </button>
            <button
              type="button"
              disabled={isLoading || availableCheckpoints.length === 0}
              onClick={() => onApplyToAllChange(false)}
              className={`rounded px-2.5 py-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                !applyToAllCheckpoints
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Selected Checkpoints
            </button>
          </div>
        </div>

        {!applyToAllCheckpoints && availableCheckpoints.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {availableCheckpoints.map((cp) => {
              const checked = affectedCheckpointIds.includes(cp.checkpoint_id);
              return (
                <button
                  key={cp.checkpoint_id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => onToggleCheckpointId(cp.checkpoint_id)}
                  aria-pressed={checked}
                  className={`rounded border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                    checked
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  #{cp.checkpoint_order} ({cp.distance_from_origin_miles} mi)
                </button>
              );
            })}
          </div>
        )}
      </div>

      {validationError && (
        <div
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
        >
          {validationError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isLoading}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          {isLoading && (
            <span
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent"
              aria-hidden="true"
            />
          )}
          <span>
            {isLoading
              ? 'Running Simulation...'
              : hasResult
                ? 'Re-run What-If Simulation'
                : 'Run What-If Simulation'}
          </span>
        </button>

        <button
          type="button"
          onClick={onResetControls}
          disabled={isLoading}
          className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50"
        >
          Reset Overrides
        </button>
      </div>
    </div>
  );
}
