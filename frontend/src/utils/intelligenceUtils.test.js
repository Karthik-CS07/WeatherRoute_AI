import assert from 'node:assert/strict';
import test from 'node:test';

import {
  findHotspotForCheckpoint,
  getConfidenceStyle,
  getHotspotSeverityStyle,
  resolveActiveRouteIntelligence,
} from './intelligenceUtils.js';

test('getHotspotSeverityStyle distinguishes SEVERE and HIGH hotspots', () => {
  const severe = getHotspotSeverityStyle('SEVERE');
  const high = getHotspotSeverityStyle('HIGH');

  assert.equal(severe.label, 'SEVERE HOTSPOT');
  assert.equal(high.label, 'HIGH HOTSPOT');
  assert.notEqual(severe.markerBg, high.markerBg);
});

test('getConfidenceStyle returns styles for HIGH, MODERATE, LOW, and UNAVAILABLE', () => {
  assert.equal(getConfidenceStyle('HIGH').label, 'High Confidence');
  assert.equal(getConfidenceStyle('MODERATE').label, 'Moderate Confidence');
  assert.equal(getConfidenceStyle('LOW').label, 'Low Confidence');
  assert.equal(getConfidenceStyle('UNAVAILABLE').label, 'Unavailable');
});

test('findHotspotForCheckpoint locates parent hotspot by checkpoint_id', () => {
  const hotspots = [
    { hotspot_id: 'hotspot_1', severity: 'HIGH', checkpoint_ids: ['cp_2', 'cp_3'] },
    { hotspot_id: 'hotspot_2', severity: 'SEVERE', checkpoint_ids: ['cp_6'] },
  ];

  assert.equal(findHotspotForCheckpoint(hotspots, 'cp_3')?.hotspot_id, 'hotspot_1');
  assert.equal(findHotspotForCheckpoint(hotspots, 'cp_6')?.severity, 'SEVERE');
  assert.equal(findHotspotForCheckpoint(hotspots, 'cp_9'), null);
});

test('resolveActiveRouteIntelligence supports route switching and isolates simulation/exploratory/baseline modes', () => {
  const etaRiskR1 = {
    status: 'loaded',
    data: {
      hotspots: [{ hotspot_id: 'eta_r1_hs' }],
      hotspot_summary: { total_hotspots: 1 },
      weather_confidence: { overall_confidence_level: 'HIGH', overall_confidence_score: 96 },
    },
  };
  const recData = {
    ranked_routes: [
      {
        route_id: 'route_2',
        hotspots: [{ hotspot_id: 'eta_r2_hs' }],
        hotspot_summary: { total_hotspots: 1 },
        weather_confidence: { overall_confidence_level: 'MODERATE', overall_confidence_score: 68 },
      },
    ],
  };
  const forecastData = {
    hourly_intelligence: [
      {
        hour_offset: 0,
        hotspots: [],
        hotspot_summary: { total_hotspots: 0 },
        weather_confidence: { overall_confidence_level: 'HIGH', overall_confidence_score: 94 },
      },
      {
        hour_offset: 1,
        hotspots: [{ hotspot_id: 'exp_h1_hs' }],
        hotspot_summary: { total_hotspots: 1 },
        weather_confidence: { overall_confidence_level: 'LOW', overall_confidence_score: 35 },
      },
    ],
  };
  const simulatedRoute1 = {
    route_id: 'route_1',
    hotspots: [{ hotspot_id: 'sim_r1_hs' }],
    hotspot_summary: { total_hotspots: 1 },
    weather_confidence: { overall_confidence_level: 'MODERATE', overall_confidence_score: 77 },
  };

  // Baseline ETA mode on route_1
  const etaIntelR1 = resolveActiveRouteIntelligence({
    activeMapViewMode: 'eta',
    activeRouteId: 'route_1',
    selectedRiskState: etaRiskR1,
    recommendationData: recData,
  });
  assert.equal(etaIntelR1.hotspots[0].hotspot_id, 'eta_r1_hs');
  assert.equal(etaIntelR1.weatherConfidence.overall_confidence_level, 'HIGH');

  // Route switching to route_2 returns route_2's intelligence
  const etaIntelR2 = resolveActiveRouteIntelligence({
    activeMapViewMode: 'eta',
    activeRouteId: 'route_2',
    selectedRiskState: null,
    recommendationData: recData,
  });
  assert.equal(etaIntelR2.hotspots[0].hotspot_id, 'eta_r2_hs');
  assert.equal(etaIntelR2.weatherConfidence.overall_confidence_level, 'MODERATE');

  // Exploratory mode selects exact hour slice and never leaks ETA baseline
  const expIntel = resolveActiveRouteIntelligence({
    activeMapViewMode: 'exploratory',
    activeRouteId: 'route_1',
    selectedRiskState: etaRiskR1,
    activeForecastData: forecastData,
    selectedHourOffset: 1,
  });
  assert.equal(expIntel.hotspots[0].hotspot_id, 'exp_h1_hs');
  assert.equal(expIntel.weatherConfidence.overall_confidence_score, 35);

  // Simulation mode never falls back to ETA baseline even when simulated route lacks data
  const simIntel = resolveActiveRouteIntelligence({
    activeMapViewMode: 'simulation',
    activeRouteId: 'route_1',
    selectedRiskState: etaRiskR1,
    simulatedActiveRoute: simulatedRoute1,
    simulationName: 'Storm Test',
  });
  assert.equal(simIntel.hotspots[0].hotspot_id, 'sim_r1_hs');
  assert.match(simIntel.modeLabel, /Storm Test/);

  const missingSimIntel = resolveActiveRouteIntelligence({
    activeMapViewMode: 'simulation',
    activeRouteId: 'route_1',
    selectedRiskState: etaRiskR1,
    simulatedActiveRoute: null,
  });
  assert.equal(missingSimIntel.hotspots.length, 0);
  assert.equal(missingSimIntel.weatherConfidence, null);
});
