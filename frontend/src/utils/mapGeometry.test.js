import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildMapCheckpoints,
  escapeHtml,
  geoJsonToLatLngs,
  getCheckpointRiskColor,
  getRoutePolylineStyle,
  isValidLatLng,
} from './mapGeometry.js';

test('geoJsonToLatLngs converts [lon, lat] into Leaflet [lat, lon]', () => {
  const result = geoJsonToLatLngs({
    type: 'LineString',
    coordinates: [
      [-96.799759, 32.781339],
      [-95.363433, 29.760496],
    ],
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.latLngs, [
    [32.781339, -96.799759],
    [29.760496, -95.363433],
  ]);
});

test('geoJsonToLatLngs handles missing and invalid GeoJSON gracefully', () => {
  assert.equal(geoJsonToLatLngs(null).valid, false);
  assert.equal(geoJsonToLatLngs({ type: 'Point', coordinates: [-96, 32] }).valid, false);
  assert.equal(geoJsonToLatLngs({ type: 'LineString', coordinates: [[-96, 32]] }).valid, false);
  assert.equal(isValidLatLng(95, -96), false);
  assert.equal(isValidLatLng(32.7, -185), false);
});

test('getRoutePolylineStyle highlights selected route over unselected routes', () => {
  const selected = getRoutePolylineStyle(0, true, false);
  const unselected = getRoutePolylineStyle(1, false, false);
  const preferred = getRoutePolylineStyle(1, true, true);

  assert.ok(selected.weight > unselected.weight);
  assert.ok(selected.opacity > unselected.opacity);
  assert.equal(preferred.color, '#10b981');
});

test('getCheckpointRiskColor returns consistent colors for all levels including UNKNOWN', () => {
  assert.equal(getCheckpointRiskColor('LOW').fill, '#22c55e');
  assert.equal(getCheckpointRiskColor('MODERATE').fill, '#eab308');
  assert.equal(getCheckpointRiskColor('HIGH').fill, '#f97316');
  assert.equal(getCheckpointRiskColor('SEVERE').fill, '#ef4444');
  assert.equal(getCheckpointRiskColor('UNKNOWN').fill, '#94a3b8');
  assert.equal(getCheckpointRiskColor(undefined).fill, '#94a3b8');
});

test('buildMapCheckpoints merges weather and risk, deduplicates, and handles empty data', () => {
  assert.deepEqual(buildMapCheckpoints(null, null), []);
  assert.deepEqual(buildMapCheckpoints({ checkpoints: [] }, null), []);

  const weatherData = {
    checkpoints: [
      {
        checkpoint_id: 'checkpoint_2',
        checkpoint_order: 2,
        latitude: 31.5,
        longitude: -96.1,
        distance_from_origin_miles: 100,
      },
      {
        checkpoint_id: 'checkpoint_1',
        checkpoint_order: 1,
        latitude: 32.78,
        longitude: -96.8,
        distance_from_origin_miles: 0,
      },
      // Duplicate coordinate for checkpoint_1 should be omitted
      {
        checkpoint_id: 'checkpoint_1',
        checkpoint_order: 1,
        latitude: 32.78,
        longitude: -96.8,
        distance_from_origin_miles: 0,
      },
    ],
  };

  const riskData = {
    checkpoints: [
      {
        checkpoint_id: 'checkpoint_2',
        risk_assessment: { risk_level: 'HIGH', overall_risk_score: 62 },
      },
    ],
  };

  const merged = buildMapCheckpoints(weatherData, riskData);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].checkpoint_id, 'checkpoint_1');
  assert.equal(merged[0].risk_level, 'UNKNOWN');
  assert.equal(merged[1].checkpoint_id, 'checkpoint_2');
  assert.equal(merged[1].risk_level, 'HIGH');
  assert.equal(merged[1].marker_colors.fill, '#f97316');
});

test('escapeHtml sanitizes popup strings', () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
});
