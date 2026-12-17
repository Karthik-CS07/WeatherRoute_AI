import SimulationComparison from './SimulationComparison';
import SimulationControls from './SimulationControls';
import { buildDefaultSimulationControls } from '../utils/workspaceUtils';

export default function WhatIfSimulationPanel({
  routes,
  weatherByRoute,
  activeRouteId,
  departureDatetime,
  baselineLoadProfile,
  simulationState,
  onRunSimulation,
  onEnterSimulationView,
  onExitSimulationView,
}) {
  if (!routes || routes.length === 0) {
    return null;
  }

  const defaults = buildDefaultSimulationControls(baselineLoadProfile);
  const {
    status,
    data,
    error,
    validationError,
    simulationViewActive,
    simulationName = defaults.simulationName,
    setSimulationName,
    simulatedLoadProfile = defaults.simulatedLoadProfile,
    setSimulatedLoadProfile,
    departureDelayHours = defaults.departureDelayHours,
    setDepartureDelayHours,
    enabledOverrides = defaults.enabledOverrides,
    toggleOverride,
    overrideValues = defaults.overrideValues,
    setOverrideValue,
    applyToAllCheckpoints = defaults.applyToAllCheckpoints,
    setApplyToAllCheckpoints,
    affectedCheckpointIds = defaults.affectedCheckpointIds,
    toggleCheckpointId,
    resetControls,
  } = simulationState || {};

  const activeWeatherData = activeRouteId ? weatherByRoute?.[activeRouteId]?.data : null;
  const availableCheckpoints = activeWeatherData?.checkpoints || [];

  const handleSubmit = () => {
    onRunSimulation({
      simulationName,
      routes,
      weatherByRoute,
      departureDatetime,
      baselineLoadProfile,
      simulatedLoadProfile,
      departureDelayHours,
      enabledOverrides,
      overrideValues,
      applyToAllCheckpoints,
      affectedCheckpointIds,
    });
  };

  return (
    <section
      className="space-y-5 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
      aria-label="What-If Simulation Engine"
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              What-If Simulation Engine
            </p>
            {simulationViewActive && data && (
              <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                Map Showing: [SIMULATED] {data.simulation_name}
              </span>
            )}
          </div>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            Simulate Hypothetical Weather, Load &amp; Departure Changes
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Test hypothetical overrides against your baseline routes without modifying
            original forecast, risk, or recommendation records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && !simulationViewActive && (
            <button
              type="button"
              onClick={onEnterSimulationView}
              className="rounded-md border border-blue-700 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100"
            >
              Show Simulated Results on Map
            </button>
          )}
          {simulationViewActive && (
            <button
              type="button"
              onClick={onExitSimulationView}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Return to Baseline Map
            </button>
          )}
        </div>
      </div>

      <SimulationControls
        simulationName={simulationName}
        onSimulationNameChange={setSimulationName}
        simulatedLoadProfile={simulatedLoadProfile}
        onLoadProfileChange={setSimulatedLoadProfile}
        departureDelayHours={departureDelayHours}
        onDepartureDelayChange={setDepartureDelayHours}
        enabledOverrides={enabledOverrides}
        onToggleOverride={toggleOverride}
        overrideValues={overrideValues}
        onOverrideValueChange={setOverrideValue}
        applyToAllCheckpoints={applyToAllCheckpoints}
        onApplyToAllChange={setApplyToAllCheckpoints}
        affectedCheckpointIds={affectedCheckpointIds}
        onToggleCheckpointId={toggleCheckpointId}
        availableCheckpoints={availableCheckpoints}
        validationError={validationError}
        isLoading={status === 'loading'}
        hasResult={Boolean(data)}
        onRunSimulation={handleSubmit}
        onResetControls={() => resetControls?.(baselineLoadProfile)}
      />

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Simulation failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            className="shrink-0 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data && <SimulationComparison simulationData={data} />}
    </section>
  );
}
