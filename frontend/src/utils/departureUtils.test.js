import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildScenarioMapCheckpoints,
  DEFAULT_DEPARTURE_OFFSETS,
  formatDepartureOffset,
  getScenarioRouteResult,
  getSelectedScenario,
} from './departureUtils.js';

function makeAdvisorData() {
  return {
    recommended_scenario_id: 'offset_4h',
    recommendation_status: 'RECOMMENDED',
    scenarios: [
      {
        scenario_id: 'offset_0h',
        offset_hours: 0,
        display_label: 'Current Departure (0h)',
        is_recommended: false,
        routes: [
          {
            route_id: 'route_1',
            route_name: 'Route A',
            risk_score: 48,
            checkpoint_assessments: [
              {
                checkpoint_id: 'cp2',
                checkpoint_order: 2,
                latitude: 31.2,
                longitude: -96.1,
                weather: { available: true, forecast_time: '2026-12-17T09:00:00-06:00' },
                risk_assessment: { risk_level: 'MODERATE', overall_risk_score: 48 },
              },
              {
                checkpoint_id: 'cp1',
                checkpoint_order: 1,
                latitude: 32.78,
                longitude: -96.8,
                weather: { available: false },
                risk_assessment: { risk_level: 'UNKNOWN', overall_risk_score: null },
              },
            ],
          },
        ],
      },
      {
        scenario_id: 'offset_4h',
        offset_hours: 4,
        display_label: '+4 Hours Later',
        is_recommended: true,
        routes: [
          {
            route_id: 'route_1',
            route_name: 'Route A',
            risk_score: 8,
            checkpoint_assessments: [
              {
                checkpoint_id: 'cp1',
                checkpoint_order: 1,
                latitude: 32.78,
                longitude: -96.8,
                weather: { available: true, forecast_time: '2026-12-17T12:00:00-06:00' },
                risk_assessment: { risk_level: 'LOW', overall_risk_score: 8 },
              },
            ],
          },
          {
            route_id: 'route_2',
            route_name: 'Route B',
            risk_score: 12,
            checkpoint_assessments: [],
          },
        ],
      },
    ],
  };
}

test('DEFAULT_DEPARTURE_OFFSETS and formatDepartureOffset match Phase 8 defaults', () => {
  assert.deepEqual(DEFAULT_DEPARTURE_OFFSETS, [0, 1, 2, 4, 6, 12]);
  assert.equal(formatDepartureOffset(0), '0h (Current)');
  assert.equal(formatDepartureOffset(4), '+4h');
});

test('getSelectedScenario handles explicit selection, recommended fallback, and empty state', () => {
  const data = makeAdvisorData();
  assert.equal(getSelectedScenario(data, 'offset_0h').scenario_id, 'offset_0h');
  assert.equal(getSelectedScenario(data, null).scenario_id, 'offset_4h');
  assert.equal(getSelectedScenario({ scenarios: [] }, null), null);
  assert.equal(getSelectedScenario(null, null), null);
});

test('getScenarioRouteResult finds requested route or falls back cleanly', () => {
  const data = makeAdvisorData();
  const s4 = getSelectedScenario(data, 'offset_4h');
  assert.equal(getScenarioRouteResult(s4, 'route_2').route_id, 'route_2');
  assert.equal(getScenarioRouteResult(s4, 'missing').route_id, 'route_1');
  assert.equal(getScenarioRouteResult(null, 'route_1'), null);
});

test('buildScenarioMapCheckpoints orders checkpoints and preserves UNKNOWN styling', () => {
  const data = makeAdvisorData();
  const s0 = getSelectedScenario(data, 'offset_0h');
  const r1 = getScenarioRouteResult(s0, 'route_1');
  const mapCps = buildScenarioMapCheckpoints(r1);

  assert.equal(mapCps.length, 2);
  assert.equal(mapCps[0].checkpoint_id, 'cp1');
  assert.equal(mapCps[0].risk_level, 'UNKNOWN');
  assert.equal(mapCps[0].marker_colors.fill, '#94a3b8');
  assert.equal(mapCps[1].checkpoint_id, 'cp2');
  assert.equal(mapCps[1].risk_level, 'MODERATE');
  assert.equal(mapCps[1].marker_colors.fill, '#eab308');
  assert.deepEqual(buildScenarioMapCheckpoints({ checkpoint_assessments: [] }), []);
});
