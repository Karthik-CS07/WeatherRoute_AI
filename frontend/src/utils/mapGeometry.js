/**
 * Pure Leaflet & GeoJSON helper utilities for WeatherRoute AI map visualization.
 */

export const RISK_MARKER_COLORS = {
  LOW: { fill: '#22c55e', stroke: '#15803d', label: 'Low Risk' },
  MODERATE: { fill: '#eab308', stroke: '#a16207', label: 'Moderate Risk' },
  HIGH: { fill: '#f97316', stroke: '#c2410c', label: 'High Risk' },
  SEVERE: { fill: '#ef4444', stroke: '#b91c1c', label: 'Severe Risk' },
  UNKNOWN: { fill: '#94a3b8', stroke: '#475569', label: 'Unknown Risk' },
};

const ROUTE_PALETTE = ['#38bdf8', '#a78bfa', '#2dd4bf', '#f472b6'];

/**
 * Validate finite latitude (-90..90) and longitude (-180..180).
 */
export function isValidLatLng(latitude, longitude) {
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return false;
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return false;
  }
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}

/**
 * Convert GeoJSON LineString ([longitude, latitude]) to Leaflet [latitude, longitude] pairs.
 */
export function geoJsonToLatLngs(geometry) {
  if (!geometry || typeof geometry !== 'object' || geometry.type !== 'LineString') {
    return {
      valid: false,
      latLngs: [],
      error: 'Route geometry must be a GeoJSON LineString.',
    };
  }

  if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) {
    return {
      valid: false,
      latLngs: [],
      error: 'Route LineString must contain at least two coordinate pairs.',
    };
  }

  const latLngs = [];
  for (const point of geometry.coordinates) {
    if (!Array.isArray(point) || point.length < 2) {
      continue;
    }
    const [lon, lat] = point;
    if (isValidLatLng(lat, lon)) {
      latLngs.push([lat, lon]);
    }
  }

  if (latLngs.length < 2) {
    return {
      valid: false,
      latLngs: [],
      error: 'Route geometry contains insufficient valid coordinates.',
    };
  }

  return {
    valid: true,
    latLngs,
    error: null,
  };
}

/**
 * Determine polyline stroke color and prominence for a route alternative.
 */
export function getRoutePolylineStyle(routeIndex, isSelected, isPreferred) {
  const baseColor = ROUTE_PALETTE[routeIndex % ROUTE_PALETTE.length];
  if (isSelected) {
    return {
      color: isPreferred ? '#10b981' : baseColor,
      weight: 6,
      opacity: 0.95,
      dashArray: null,
    };
  }
  return {
    color: isPreferred ? '#34d399' : baseColor,
    weight: 3.5,
    opacity: 0.5,
    dashArray: '6, 6',
  };
}

/**
 * Resolve risk marker colors consistently from Phase 4 risk classification.
 */
export function getCheckpointRiskColor(riskLevel) {
  return RISK_MARKER_COLORS[riskLevel] || RISK_MARKER_COLORS.UNKNOWN;
}

/**
 * Merge Phase 3 weather checkpoints and Phase 4 risk assessments into deduplicated map points.
 */
export function buildMapCheckpoints(weatherData, riskData) {
  const rawCheckpoints = weatherData?.checkpoints;
  if (!Array.isArray(rawCheckpoints) || rawCheckpoints.length === 0) {
    return [];
  }

  const riskById = new Map();
  const confById = new Map();
  if (Array.isArray(riskData?.checkpoints)) {
    for (const cp of riskData.checkpoints) {
      if (cp?.checkpoint_id) {
        riskById.set(cp.checkpoint_id, cp.risk_assessment || null);
        if (cp.data_confidence) {
          confById.set(cp.checkpoint_id, cp.data_confidence);
        }
      }
    }
  }

  const seenCoords = new Set();
  const merged = [];

  for (const cp of rawCheckpoints) {
    if (!cp || !isValidLatLng(cp.latitude, cp.longitude)) {
      continue;
    }

    const dedupKey = `${cp.checkpoint_id || ''}:${cp.latitude.toFixed(5)},${cp.longitude.toFixed(5)}`;
    if (seenCoords.has(dedupKey)) {
      continue;
    }
    seenCoords.add(dedupKey);

    const riskAssessment = riskById.get(cp.checkpoint_id) || cp.risk_assessment || null;
    const dataConfidence = confById.get(cp.checkpoint_id) || cp.data_confidence || null;
    const riskLevel = riskAssessment?.risk_level || 'UNKNOWN';

    merged.push({
      ...cp,
      risk_assessment: riskAssessment,
      data_confidence: dataConfidence,
      risk_level: riskLevel,
      marker_colors: getCheckpointRiskColor(riskLevel),
    });
  }

  return merged.sort((a, b) => (a.checkpoint_order || 0) - (b.checkpoint_order || 0));
}

/**
 * Escape HTML entities before injecting text into Leaflet popup markup.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
