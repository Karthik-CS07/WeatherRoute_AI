import { useState } from 'react';

import SimulationComparison from './SimulationComparison';
import SimulationControls from './SimulationControls';
import { SIMULATION_OVERRIDE_FIELDS } from '../utils/constants';

function buildInitialOverrideValues() {
  const values = {};
  for (const field of SIMULATION_OVERRIDE_FIELDS) {
    values[field.key] = field.defaultValue;
  }
  return values;
}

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
  const [simulationName, setSimulationName] = useState('Storm & Load Stress Test');
  const [simulatedLoadProfile, setSimulatedLoadProfile] = useState(
    baselineLoadProfile || 'STANDARD_TRUCK'
  );
  const [departureDelayHours, setDepartureDelayHours] = useState(0);
  const [enabledOverrides, setEnabledOverrides] = useState({});
  const [overrideValues, setOverrideValues] = useState(buildInitialOverrideValues);
  const [applyToAllCheckpoints, setApplyToAllCheckpoints] = useState(true);
  const [affectedCheckpointIds, setAffectedCheckpointIds] = useState([]);

  if (!routes || routes.length === 0) {
    return null;
  }

  const activeWeatherData = activeRouteId ? weatherByRoute?.[activeRouteId]?.data : null;
  const availableCheckpoints = activeWeatherData?.checkpoints || [];

  const handleToggleOverride = (key) => {
    setEnabledOverrides((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleOverrideValueChange = (key, val) => {
    setOverrideValues((prev) => ({ ...prev, [key]: val }));
  };

  const handleToggleCheckpointId = (cpId) => {
    setAffectedCheckpointIds((prev) =>
      prev.includes(cpId) ? prev.filter((id) => id !== cpId) : [...prev, cpId]
    );
  };

  const handleResetControls = () => {
    setSimulationName('Storm & Load Stress Test');
    setSimulatedLoadProfile(baselineLoadProfile || 'STANDARD_TRUCK');
    setDepartureDelayHours(0);
    setEnabledOverrides({});
    setOverrideValues(buildInitialOverrideValues());
    setApplyToAllCheckpoints(true);
    setAffectedCheckpointIds([]);
  };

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

  const { status, data, error, validationError, simulationViewActive } = simulationState;

  return (
    <section
      className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      aria-label="What-If Simulation Engine"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-400">
              What-If Simulation Engine
            </p>
            {simulationViewActive && data && (
              <span className="rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                Map Showing: SIMULATED ({data.simulation_name})
              </span>
            )}
          </div>
          <h3 className="mt-1 text-lg font-semibold text-white">
            Simulate Hypothetical Weather, Load &amp; Departure Changes
          </h3>
          <p className="mt-1 text-xs text-slate-400">
            Test hypothetical overrides against your baseline routes without modifying
            original Phase 3–8 forecast, risk, or recommendation records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && !simulationViewActive && (
            <button
              type="button"
              onClick={onEnterSimulationView}
              className="rounded-lg border border-fuchsia-500/40 bg-fuchsia-500/15 px-3 py-2 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
            >
              Show Simulated Results on Map
            </button>
          )}
          {simulationViewActive && (
            <button
              type="button"
              onClick={onExitSimulationView}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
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
        onToggleOverride={handleToggleOverride}
        overrideValues={overrideValues}
        onOverrideValueChange={handleOverrideValueChange}
        applyToAllCheckpoints={applyToAllCheckpoints}
        onApplyToAllChange={setApplyToAllCheckpoints}
        affectedCheckpointIds={affectedCheckpointIds}
        onToggleCheckpointId={handleToggleCheckpointId}
        availableCheckpoints={availableCheckpoints}
        validationError={validationError}
        isLoading={status === 'loading'}
        hasResult={Boolean(data)}
        onRunSimulation={handleSubmit}
        onResetControls={handleResetControls}
      />

      {status === 'error' && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <span className="font-semibold">Simulation failed:</span> {error}
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            className="shrink-0 rounded-lg border border-rose-400/40 bg-rose-950/50 px-3 py-1.5 font-medium text-rose-100 hover:bg-rose-900/60"
          >
            Retry
          </button>
        </div>
      )}

      {status === 'loaded' && data && <SimulationComparison simulationData={data} />}
    </section>
  );
}
