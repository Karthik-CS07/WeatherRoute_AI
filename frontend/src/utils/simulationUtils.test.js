import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildSimulationMapCheckpoints,
  buildWeatherOverridesPayload,
  getSimulatedRouteById,
  validateSimulationInputs,
} from './simulationUtils.js';

test('buildWeatherOverridesPayload only includes enabled numeric overrides', () => {
  const payload = buildWeatherOverridesPayload(
    { wind_speed: true, precipitation: true, visibility: false },
    { wind_speed: '65', precipitation: 18, visibility: 500 }
  );

  assert.deepEqual(payload, {
    wind_speed: 65,
    precipitation: 18,
  });
});

test('validateSimulationInputs accepts valid baseline/combined inputs', () => {
  const err = validateSimulationInputs({
    routes: [{ route_id: 'route_1' }],
    departureDatetime: '2026-12-17T08:00:00-06:00',
    departureDelayHours: 2,
    enabledOverrides: { wind_speed: true },
    overrideValues: { wind_speed: 70 },
    applyToAllCheckpoints: true,
    affectedCheckpointIds: [],
    hasBaselineCheckpoints: true,
  });

  assert.equal(err, null);
});

test('validateSimulationInputs rejects invalid delay and out-of-range overrides', () => {
  const delayErr = validateSimulationInputs({
    routes: [{ route_id: 'route_1' }],
    departureDatetime: '2026-12-17T08:00:00-06:00',
    departureDelayHours: 72,
    enabledOverrides: {},
    overrideValues: {},
    applyToAllCheckpoints: true,
    affectedCheckpointIds: [],
    hasBaselineCheckpoints: true,
  });
  assert.match(delayErr, /between 0 and 48/);

  const rangeErr = validateSimulationInputs({
    routes: [{ route_id: 'route_1' }],
    departureDatetime: '2026-12-17T08:00:00-06:00',
    departureDelayHours: 0,
    enabledOverrides: { wind_speed: true },
    overrideValues: { wind_speed: 999 },
    applyToAllCheckpoints: true,
    affectedCheckpointIds: [],
    hasBaselineCheckpoints: true,
  });
  assert.match(rangeErr, /between 0 and 250/);

  const scopeErr = validateSimulationInputs({
    routes: [{ route_id: 'route_1' }],
    departureDatetime: '2026-12-17T08:00:00-06:00',
    departureDelayHours: 0,
    enabledOverrides: { wind_speed: true },
    overrideValues: { wind_speed: 65 },
    applyToAllCheckpoints: false,
    affectedCheckpointIds: [],
    hasBaselineCheckpoints: true,
  });
  assert.match(scopeErr, /Select at least one checkpoint/);
});

test('validateSimulationInputs requires departure time when delay > 0 or baseline missing', () => {
  const err = validateSimulationInputs({
    routes: [{ route_id: 'route_1' }],
    departureDatetime: '',
    departureDelayHours: 2,
    enabledOverrides: {},
    overrideValues: {},
    applyToAllCheckpoints: true,
    affectedCheckpointIds: [],
    hasBaselineCheckpoints: true,
  });

  assert.match(err, /departure date & time is required/i);
});

test('getSimulatedRouteById resolves requested route or falls back to first route', () => {
  const data = {
    simulated: {
      routes: [
        { route_id: 'route_1', route_name: 'Route A' },
        { route_id: 'route_2', route_name: 'Route B' },
      ],
    },
  };

  assert.equal(getSimulatedRouteById(data, 'route_2')?.route_name, 'Route B');
  assert.equal(getSimulatedRouteById(data, 'unknown_id')?.route_id, 'route_1');
  assert.equal(getSimulatedRouteById(null, 'route_1'), null);
});

test('buildSimulationMapCheckpoints sorts, colors, and preserves UNKNOWN and SIMULATED metadata', () => {
  const checkpoints = buildSimulationMapCheckpoints({
    checkpoints: [
      {
        checkpoint_id: 'cp_2',
        checkpoint_order: 2,
        latitude: 31.0,
        longitude: -96.0,
        weather_source: 'SIMULATED',
        weather: { available: true, forecast_time: '2026-12-17T10:00:00-06:00' },
        risk_assessment: { risk_level: 'SEVERE', overall_risk_score: 85 },
      },
      {
        checkpoint_id: 'cp_1',
        checkpoint_order: 1,
        latitude: 32.77,
        longitude: -96.79,
        weather_source: 'BASELINE_FORECAST',
        weather: { available: false },
        risk_assessment: null,
      },
    ],
  });

  assert.equal(checkpoints.length, 2);
  assert.equal(checkpoints[0].checkpoint_id, 'cp_1');
  assert.equal(checkpoints[0].risk_level, 'UNKNOWN');
  assert.equal(checkpoints[1].checkpoint_id, 'cp_2');
  assert.equal(checkpoints[1].risk_level, 'SEVERE');
  assert.equal(checkpoints[1].weather_source, 'SIMULATED');
  assert.equal(checkpoints[1].forecast_time, '2026-12-17T10:00:00-06:00');
});
