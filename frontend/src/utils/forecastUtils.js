import { getCheckpointRiskColor, isValidLatLng } from './mapGeometry.js';

const SEVERITY_RANK = {
  UNKNOWN: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
  SEVERE: 4,
};

/**
 * Return current local timestamp in ISO 8601 format with local timezone offset.
 */
export function getNowIsoWithLocalOffset() {
  const now = new Date();
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const offH = String(Math.floor(abs / 60)).padStart(2, '0');
  const offM = String(abs % 60).padStart(2, '0');

  const pad = (n) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}:${pad(now.getMinutes())}:00`;
  return `${datePart}T${timePart}${sign}${offH}:${offM}`;
}

/**
 * Clamp forecast hour offset safely into 0..maxHorizon.
 */
export function clampHourOffset(hourOffset, maxHorizon = 48) {
  const num = Number(hourOffset);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.max(0, Math.min(maxHorizon, Math.round(num)));
}

/**
 * Extract checkpoint weather + risk slice for a specific hour offset from route-forecast data.
 * Never invents missing values; unavailable slots remain UNKNOWN.
 */
export function extractForecastSliceAtHour(routeForecastData, hourOffset = 0) {
  const rawCheckpoints = routeForecastData?.checkpoints;
  if (!Array.isArray(rawCheckpoints) || rawCheckpoints.length === 0) {
    return [];
  }

  const maxH = routeForecastData.horizon_hours ?? 48;
  const clampedHour = clampHourOffset(hourOffset, maxH);

  return rawCheckpoints
    .filter((cp) => cp && isValidLatLng(cp.latitude, cp.longitude))
    .map((cp) => {
      const slot =
        cp.hourly_forecasts?.find((item) => item.hour_offset === clampedHour) ||
        cp.hourly_forecasts?.[clampedHour] ||
        null;

      const weather = slot?.weather || { available: false };
      const riskAssessment = slot?.risk_assessment || {
        overall_risk_score: null,
        risk_level: 'UNKNOWN',
        data_status: 'UNAVAILABLE',
        factors: {},
        explanations: ['Forecast data is unavailable for this checkpoint hour.'],
      };
      const riskLevel = riskAssessment.risk_level || 'UNKNOWN';

      return {
        checkpoint_id: cp.checkpoint_id,
        checkpoint_order: cp.checkpoint_order,
        latitude: cp.latitude,
        longitude: cp.longitude,
        distance_from_origin_miles: cp.distance_from_origin_miles,
        estimated_arrival_time: cp.estimated_arrival_time,
        hour_offset: clampedHour,
        forecast_time: slot?.forecast_time || weather?.forecast_time || null,
        weather,
        risk_assessment: riskAssessment,
        data_confidence: slot?.data_confidence || null,
        risk_level: riskLevel,
        marker_colors: getCheckpointRiskColor(riskLevel),
      };
    })
    .sort((a, b) => (a.checkpoint_order || 0) - (b.checkpoint_order || 0));
}

/**
 * Compute aggregate forecast summary for the selected hour using only non-null values.
 */
export function computeForecastSummary(
  checkpointsAtHour,
  selectedHourOffset = 0,
  selectedForecastTime = null
) {
  if (!Array.isArray(checkpointsAtHour) || checkpointsAtHour.length === 0) {
    return {
      selectedHourOffset,
      selectedForecastTime,
      totalCount: 0,
      availableCount: 0,
      unavailableCount: 0,
      averageTemperatureC: null,
      maxWindGustKmh: null,
      maxPrecipitationMm: null,
      highestRisk: null,
    };
  }

  let availableCount = 0;
  let unavailableCount = 0;
  const temps = [];
  const gusts = [];
  const precips = [];
  let highestRisk = null;

  for (const cp of checkpointsAtHour) {
    const weather = cp.weather;
    const risk = cp.risk_assessment;

    if (weather?.available) {
      availableCount += 1;
      if (typeof weather.temperature_c === 'number' && Number.isFinite(weather.temperature_c)) {
        temps.push(weather.temperature_c);
      }
      if (typeof weather.wind_gusts_kmh === 'number' && Number.isFinite(weather.wind_gusts_kmh)) {
        gusts.push(weather.wind_gusts_kmh);
      }
      if (
        typeof weather.precipitation_mm === 'number' &&
        Number.isFinite(weather.precipitation_mm)
      ) {
        precips.push(weather.precipitation_mm);
      }
    } else {
      unavailableCount += 1;
    }

    if (
      risk &&
      risk.overall_risk_score !== null &&
      risk.overall_risk_score !== undefined &&
      risk.risk_level !== 'UNKNOWN'
    ) {
      if (!highestRisk || risk.overall_risk_score > highestRisk.overall_risk_score) {
        highestRisk = {
          checkpoint_id: cp.checkpoint_id,
          checkpoint_order: cp.checkpoint_order,
          distance_from_origin_miles: cp.distance_from_origin_miles,
          overall_risk_score: risk.overall_risk_score,
          risk_level: risk.risk_level,
        };
      }
    }
  }

  const resolvedTime =
    selectedForecastTime ||
    checkpointsAtHour.find((cp) => cp.forecast_time)?.forecast_time ||
    null;

  return {
    selectedHourOffset,
    selectedForecastTime: resolvedTime,
    totalCount: checkpointsAtHour.length,
    availableCount,
    unavailableCount,
    averageTemperatureC:
      temps.length > 0
        ? Math.round((temps.reduce((sum, t) => sum + t, 0) / temps.length) * 10) / 10
        : null,
    maxWindGustKmh: gusts.length > 0 ? Math.max(...gusts) : null,
    maxPrecipitationMm: precips.length > 0 ? Math.max(...precips) : null,
    highestRisk,
  };
}

/**
 * Build checkpoint-anchored heatmap corridor spans between adjacent known checkpoints.
 * Never interpolates across missing or UNKNOWN checkpoints.
 */
export function buildHeatmapSegments(checkpointsAtHour) {
  if (!Array.isArray(checkpointsAtHour) || checkpointsAtHour.length < 2) {
    return [];
  }

  const segments = [];
  for (let i = 0; i < checkpointsAtHour.length - 1; i += 1) {
    const start = checkpointsAtHour[i];
    const end = checkpointsAtHour[i + 1];

    if (
      !start.weather?.available ||
      !end.weather?.available ||
      start.risk_level === 'UNKNOWN' ||
      end.risk_level === 'UNKNOWN'
    ) {
      continue;
    }

    const dominantLevel =
      (SEVERITY_RANK[start.risk_level] || 0) >= (SEVERITY_RANK[end.risk_level] || 0)
        ? start.risk_level
        : end.risk_level;

    segments.push({
      id: `${start.checkpoint_id}->${end.checkpoint_id}`,
      latLngs: [
        [start.latitude, start.longitude],
        [end.latitude, end.longitude],
      ],
      risk_level: dominantLevel,
      color: getCheckpointRiskColor(dominantLevel).fill,
      isInterpolated: true,
    });
  }

  return segments;
}
