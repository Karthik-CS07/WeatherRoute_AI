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
    <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-xs">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label
            htmlFor="sim-name-input"
            className="mb-1.5 block font-medium text-slate-300"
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
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          />
        </div>

        <div>
          <label
            htmlFor="sim-load-profile"
            className="mb-1.5 block font-medium text-slate-300"
          >
            Simulated Load Profile
          </label>
          <select
            id="sim-load-profile"
            value={simulatedLoadProfile}
            onChange={(e) => onLoadProfileChange(e.target.value)}
            disabled={isLoading}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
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
            className="mb-1.5 block font-medium text-slate-300"
          >
            Simulated Departure Delay
          </label>
          <select
            id="sim-delay-select"
            value={departureDelayHours}
            onChange={(e) => onDepartureDelayChange(Number(e.target.value))}
            disabled={isLoading}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
          >
            {SIMULATION_DELAY_OPTIONS.map((hours) => (
              <option key={hours} value={hours}>
                {hours === 0 ? '0 hours (No Delay)' : `+${hours} hour${hours > 1 ? 's' : ''} delay`}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-slate-800/80 pt-4">
        <p className="font-semibold text-slate-200">
          Hypothetical Weather Factor Overrides (labeled SIMULATED)
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SIMULATION_OVERRIDE_FIELDS.map((field) => {
            const enabled = Boolean(enabledOverrides[field.key]);
            const value = overrideValues[field.key] ?? field.defaultValue;
            return (
              <div
                key={field.key}
                className={`rounded-lg border p-3 transition ${
                  enabled
                    ? 'border-fuchsia-500/40 bg-fuchsia-500/5'
                    : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={isLoading}
                      onChange={() => onToggleOverride(field.key)}
                      className="h-3.5 w-3.5 accent-fuchsia-400"
                    />
                    <span>
                      {field.label} ({field.unit})
                    </span>
                  </span>
                  {enabled && (
                    <span className="font-mono text-[11px] font-semibold text-fuchsia-300">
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
                      className="h-1.5 w-full cursor-pointer accent-fuchsia-400"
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
                      className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-white"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 border-t border-slate-800/80 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-200">
            Weather Override Scope
          </span>
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => onApplyToAllChange(true)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                applyToAllCheckpoints
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              All Checkpoints
            </button>
            <button
              type="button"
              disabled={isLoading || availableCheckpoints.length === 0}
              onClick={() => onApplyToAllChange(false)}
              className={`rounded-md px-2.5 py-1 font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                !applyToAllCheckpoints
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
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
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                    checked
                      ? 'border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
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
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
        >
          {validationError}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={onRunSimulation}
          disabled={isLoading}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-fuchsia-500 px-5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-fuchsia-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading && (
            <span
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-950 border-t-transparent"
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
          className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
        >
          Reset Overrides
        </button>
      </div>
    </div>
  );
}
