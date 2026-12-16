import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildHeatmapSegments,
  clampHourOffset,
  computeForecastSummary,
  extractForecastSliceAtHour,
} from './forecastUtils.js';

function makeForecastPayload() {
  return {
    route_id: 'route_1',
    horizon_hours: 48,
    checkpoints: [
      {
        checkpoint_id: 'checkpoint_1',
        checkpoint_order: 1,
        latitude: 32.78,
        longitude: -96.8,
        distance_from_origin_miles: 0,
        estimated_arrival_time: '2026-12-17T08:00:00-06:00',
        hourly_forecasts: [
          {
            hour_offset: 0,
            forecast_time: '2026-12-17T06:00:00-06:00',
            weather: {
              available: true,
              temperature_c: 10.0,
              wind_gusts_kmh: 20.0,
              precipitation_mm: 0.0,
            },
            risk_assessment: { overall_risk_score: 5, risk_level: 'LOW' },
          },
          {
            hour_offset: 12,
            forecast_time: '2026-12-17T18:00:00-06:00',
            weather: {
              available: true,
              temperature_c: 18.0,
              wind_gusts_kmh: 65.0,
              precipitation_mm: 8.5,
            },
            risk_assessment: { overall_risk_score: 58, risk_level: 'HIGH' },
          },
        ],
      },
      {
        checkpoint_id: 'checkpoint_2',
        checkpoint_order: 2,
        latitude: 31.2,
        longitude: -96.1,
        distance_from_origin_miles: 120,
        estimated_arrival_time: '2026-12-17T10:00:00-06:00',
        hourly_forecasts: [
          {
            hour_offset: 0,
            forecast_time: '2026-12-17T06:00:00-06:00',
            weather: {
              available: true,
              temperature_c: 12.0,
              wind_gusts_kmh: 25.0,
              precipitation_mm: 1.0,
            },
            risk_assessment: { overall_risk_score: 12, risk_level: 'LOW' },
          },
          {
            hour_offset: 12,
            forecast_time: '2026-12-17T18:00:00-06:00',
            weather: { available: false },
            risk_assessment: { overall_risk_score: null, risk_level: 'UNKNOWN' },
          },
        ],
      },
      {
        checkpoint_id: 'checkpoint_3',
        checkpoint_order: 3,
        latitude: 29.76,
        longitude: -95.36,
        distance_from_origin_miles: 240,
        estimated_arrival_time: '2026-12-17T12:00:00-06:00',
        hourly_forecasts: [
          {
            hour_offset: 0,
            forecast_time: '2026-12-17T06:00:00-06:00',
            weather: {
              available: true,
              temperature_c: 14.0,
              wind_gusts_kmh: 18.0,
              precipitation_mm: 0.0,
            },
            risk_assessment: { overall_risk_score: 8, risk_level: 'LOW' },
          },
          {
            hour_offset: 12,
            forecast_time: '2026-12-17T18:00:00-06:00',
            weather: {
              available: true,
              temperature_c: 22.0,
              wind_gusts_kmh: 35.0,
              precipitation_mm: 2.0,
            },
            risk_assessment: { overall_risk_score: 28, risk_level: 'MODERATE' },
          },
        ],
      },
    ],
  };
}

test('clampHourOffset handles bounds, prev/next steps, and reset cleanly', () => {
  assert.equal(clampHourOffset(0, 48), 0);
  assert.equal(clampHourOffset(-5, 48), 0);
  assert.equal(clampHourOffset(72, 48), 48);
  assert.equal(clampHourOffset('bad', 48), 0);
});

test('extractForecastSliceAtHour updates slice for selected hour and marks missing as UNKNOWN', () => {
  const payload = makeForecastPayload();

  const slice0 = extractForecastSliceAtHour(payload, 0);
  assert.equal(slice0.length, 3);
  assert.equal(slice0[0].risk_level, 'LOW');
  assert.equal(slice0[1].weather.temperature_c, 12.0);

  const slice12 = extractForecastSliceAtHour(payload, 12);
  assert.equal(slice12[0].risk_level, 'HIGH');
  assert.equal(slice12[1].risk_level, 'UNKNOWN');
  assert.equal(slice12[1].marker_colors.fill, '#94a3b8');
  assert.equal(slice12[2].risk_level, 'MODERATE');
});

test('computeForecastSummary ignores missing values instead of treating them as zero', () => {
  const payload = makeForecastPayload();
  const slice12 = extractForecastSliceAtHour(payload, 12);
  const summary = computeForecastSummary(slice12, 12, '2026-12-17T18:00:00-06:00');

  assert.equal(summary.availableCount, 2);
  assert.equal(summary.unavailableCount, 1);
  // Mean of 18.0 and 22.0 = 20.0 (checkpoint_2 unavailable is excluded, not counted as 0)
  assert.equal(summary.averageTemperatureC, 20.0);
  assert.equal(summary.maxWindGustKmh, 65.0);
  assert.equal(summary.maxPrecipitationMm, 8.5);
  assert.equal(summary.highestRisk.checkpoint_id, 'checkpoint_1');
  assert.equal(summary.highestRisk.risk_level, 'HIGH');
});

test('buildHeatmapSegments skips spans touching UNKNOWN checkpoints', () => {
  const payload = makeForecastPayload();
  const slice0 = extractForecastSliceAtHour(payload, 0);
  const segs0 = buildHeatmapSegments(slice0);
  assert.equal(segs0.length, 2);

  const slice12 = extractForecastSliceAtHour(payload, 12);
  const segs12 = buildHeatmapSegments(slice12);
  // Checkpoint 2 is UNKNOWN at +12h, so neither 1->2 nor 2->3 should be interpolated
  assert.equal(segs12.length, 0);
});
