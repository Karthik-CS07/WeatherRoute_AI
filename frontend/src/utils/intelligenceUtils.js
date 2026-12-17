import { CONFIDENCE_LEVEL_STYLES } from './constants.js';

export const HOTSPOT_SEVERITY_STYLES = {
  SEVERE: {
    badge: 'border-red-200 bg-red-50 text-red-800',
    card: 'border-red-200 bg-red-50/50',
    markerBg: '#dc2626',
    markerBorder: '#ffffff',
    label: 'SEVERE HOTSPOT',
  },
  HIGH: {
    badge: 'border-orange-200 bg-orange-50 text-orange-800',
    card: 'border-orange-200 bg-orange-50/50',
    markerBg: '#ea580c',
    markerBorder: '#ffffff',
    label: 'HIGH HOTSPOT',
  },
};

export function getHotspotSeverityStyle(severity) {
  return HOTSPOT_SEVERITY_STYLES[severity] || HOTSPOT_SEVERITY_STYLES.HIGH;
}

export function getConfidenceStyle(level) {
  return CONFIDENCE_LEVEL_STYLES[level] || CONFIDENCE_LEVEL_STYLES.UNAVAILABLE;
}

/**
 * Resolve hotspot and confidence intelligence strictly for the currently active map mode
 * and route without mixing simulated/exploratory/scenario results with baseline ETA data.
 */
export function resolveActiveRouteIntelligence({
  activeMapViewMode,
  activeRouteId,
  selectedWeatherState,
  selectedRiskState,
  recommendationData,
  activeForecastData,
  selectedHourOffset,
  scenarioRouteResult,
  simulatedActiveRoute,
  selectedDepartureScenario,
  simulationName,
}) {
  if (activeMapViewMode === 'simulation') {
    if (!simulatedActiveRoute) {
      return {
        mode: 'simulation',
        modeLabel: simulationName
          ? `Simulated (${simulationName})`
          : 'Simulated What-If Scenario',
        hotspots: [],
        hotspotSummary: null,
        weatherConfidence: null,
      };
    }
    return {
      mode: 'simulation',
      modeLabel: simulationName
        ? `Simulated (${simulationName})`
        : 'Simulated What-If Scenario',
      hotspots: simulatedActiveRoute.hotspots || [],
      hotspotSummary: simulatedActiveRoute.hotspot_summary || null,
      weatherConfidence: simulatedActiveRoute.weather_confidence || null,
    };
  }

  if (activeMapViewMode === 'scenario') {
    const label = selectedDepartureScenario?.display_label
      ? `Departure Scenario (${selectedDepartureScenario.display_label})`
      : 'Departure Scenario';
    if (!scenarioRouteResult) {
      return {
        mode: 'scenario',
        modeLabel: label,
        hotspots: [],
        hotspotSummary: null,
        weatherConfidence: null,
      };
    }
    return {
      mode: 'scenario',
      modeLabel: label,
      hotspots: scenarioRouteResult.hotspots || [],
      hotspotSummary: scenarioRouteResult.hotspot_summary || null,
      weatherConfidence: scenarioRouteResult.weather_confidence || null,
    };
  }

  if (activeMapViewMode === 'exploratory') {
    const hourIntel =
      activeForecastData?.hourly_intelligence?.find(
        (item) => item.hour_offset === selectedHourOffset
      ) ||
      activeForecastData?.hourly_intelligence?.[selectedHourOffset] ||
      null;

    return {
      mode: 'exploratory',
      modeLabel: `Exploratory Forecast (+${selectedHourOffset ?? 0}h)`,
      hotspots: hourIntel?.hotspots || [],
      hotspotSummary: hourIntel?.hotspot_summary || null,
      weatherConfidence: hourIntel?.weather_confidence || null,
    };
  }

  // Original ETA-based mode
  const riskData = selectedRiskState?.status === 'loaded' ? selectedRiskState.data : null;
  const recRoute =
    recommendationData?.ranked_routes?.find((r) => r.route_id === activeRouteId) || null;
  const weatherData =
    selectedWeatherState?.status === 'loaded' ? selectedWeatherState.data : null;

  return {
    mode: 'eta',
    modeLabel: 'Original ETA-Based Assessment',
    hotspots: riskData?.hotspots || recRoute?.hotspots || [],
    hotspotSummary: riskData?.hotspot_summary || recRoute?.hotspot_summary || null,
    weatherConfidence:
      riskData?.weather_confidence ||
      recRoute?.weather_confidence ||
      weatherData?.weather_confidence ||
      null,
  };
}

export function findHotspotForCheckpoint(hotspots, checkpointId) {
  if (!Array.isArray(hotspots) || !checkpointId) {
    return null;
  }
  return hotspots.find((h) => Array.isArray(h.checkpoint_ids) && h.checkpoint_ids.includes(checkpointId)) || null;
}
