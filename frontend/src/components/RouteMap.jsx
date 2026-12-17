import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { buildHeatmapSegments } from '../utils/forecastUtils';
import { getHotspotSeverityStyle } from '../utils/intelligenceUtils';
import {
  buildMapCheckpoints,
  escapeHtml,
  geoJsonToLatLngs,
  getRoutePolylineStyle,
  isValidLatLng,
} from '../utils/mapGeometry';
import { formatDuration, formatEstimatedArrival } from '../utils/formatters';

const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function createEndpointIcon(letter, bgClass) {
  return L.divIcon({
    className: 'wr-endpoint-icon',
    html: `<div style="width:26px;height:26px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2px solid #0f172a;box-shadow:0 2px 8px rgba(0,0,0,0.45);${bgClass}">${letter}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function createHotspotIcon(hotspot, isSelected) {
  const style = getHotspotSeverityStyle(hotspot.severity);
  const letter = hotspot.severity === 'SEVERE' ? 'S' : 'H';
  const size = isSelected ? 28 : 24;
  const ring = isSelected
    ? 'box-shadow:0 0 0 3px #1d4ed8,0 2px 6px rgba(15,23,42,0.35);'
    : 'box-shadow:0 1px 4px rgba(15,23,42,0.3);';
  return L.divIcon({
    className: 'wr-hotspot-icon',
    html: `<div style="width:${size}px;height:${size}px;border-radius:4px;transform:rotate(45deg);display:flex;align-items:center;justify-content:center;background:${style.markerBg};border:2px solid ${style.markerBorder};${ring}"><span style="transform:rotate(-45deg);font-weight:700;font-size:11px;color:#ffffff;">${letter}</span></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -14],
  });
}

function buildHotspotPopupHtml(hotspot) {
  const drivers = (hotspot.contributing_factors || [])
    .slice(0, 3)
    .map((f) => `${escapeHtml(f.label)}: <strong>${f.peak_score}/100</strong>`)
    .join('<br/>');
  const distText =
    hotspot.start_distance_miles === hotspot.end_distance_miles
      ? `${hotspot.start_distance_miles} mi`
      : `${hotspot.start_distance_miles}–${hotspot.end_distance_miles} mi`;

  return `
    <div style="font-size:12px;line-height:1.45;min-width:210px;color:#0f172a;">
      <div style="font-weight:700;color:#0f172a;">Hotspot #${hotspot.hotspot_order} · ${escapeHtml(hotspot.severity)}</div>
      <div style="color:#334155;margin-top:2px;">Range: <strong>${escapeHtml(distText)}</strong> · Peak Risk: <strong>${hotspot.peak_risk_score}/100</strong></div>
      <div style="font-size:11px;color:#64748b;margin-top:2px;">Checkpoints: ${escapeHtml((hotspot.checkpoint_ids || []).join(', '))}</div>
      ${drivers ? `<div style="margin-top:4px;color:#9a3412;font-size:11px;">${drivers}</div>` : ''}
    </div>
  `;
}

function buildCheckpointPopupHtml(cp) {
  const weather = cp.weather || {};
  const risk = cp.risk_assessment;
  const riskLevel = cp.risk_level || 'UNKNOWN';
  const riskScoreText =
    risk?.overall_risk_score !== null && risk?.overall_risk_score !== undefined
      ? `${risk.overall_risk_score}/100`
      : 'N/A';

  const weatherLine = !weather.available
    ? `<div style="color:#be123c;font-weight:600;margin-top:4px;">Weather: UNAVAILABLE</div>`
    : `<div style="margin-top:4px;color:#334155;">
        Temp: <strong>${weather.temperature_c ?? 'N/A'}°C</strong> ·
        Wind: <strong>${weather.wind_speed_kmh ?? 'N/A'} km/h</strong>
        ${weather.weather_description ? `<div style="color:#475569;">${escapeHtml(weather.weather_description)}</div>` : ''}
      </div>`;

  return `
    <div style="font-size:12px;line-height:1.4;min-width:190px;color:#0f172a;">
      <div style="font-weight:700;color:#0f172a;">Checkpoint #${cp.checkpoint_order} · ${cp.distance_from_origin_miles} mi</div>
      <div style="font-size:11px;color:#64748b;font-family:monospace;">${cp.latitude}, ${cp.longitude}</div>
      <div style="margin-top:4px;color:#334155;">Risk: <strong>${escapeHtml(riskLevel)}</strong> (${escapeHtml(riskScoreText)})</div>
      ${weatherLine}
    </div>
  `;
}

export default function RouteMap({
  routes = [],
  origin,
  destination,
  selectedRouteId,
  onSelectRoute,
  weatherByRoute,
  riskByRoute,
  recommendationData,
  selectedCheckpointId,
  onSelectCheckpoint,
  exploratoryCheckpoints = null,
  scenarioCheckpoints = null,
  simulationCheckpoints = null,
  viewMode = 'eta',
  heatmapEnabled = true,
  hotspots = [],
  selectedHotspotId = null,
  onSelectHotspot = null,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const heatmapLayerRef = useRef(null);
  const routesLayerRef = useRef(null);
  const endpointsLayerRef = useRef(null);
  const checkpointsLayerRef = useRef(null);
  const hotspotsLayerRef = useRef(null);
  const checkpointMarkersRef = useRef({});
  const hotspotMarkersRef = useRef({});
  const boundsByRouteRef = useRef({});
  const allBoundsRef = useRef(null);
  const onSelectRouteRef = useRef(onSelectRoute);
  const onSelectCheckpointRef = useRef(onSelectCheckpoint);
  const onSelectHotspotRef = useRef(onSelectHotspot);

  const [tileStatus, setTileStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [showCheckpoints, setShowCheckpoints] = useState(true);
  const [showAlternatives, setShowAlternatives] = useState(true);
  const [showHotspots, setShowHotspots] = useState(true);

  useEffect(() => {
    onSelectRouteRef.current = onSelectRoute;
  }, [onSelectRoute]);

  useEffect(() => {
    onSelectCheckpointRef.current = onSelectCheckpoint;
  }, [onSelectCheckpoint]);

  useEffect(() => {
    onSelectHotspotRef.current = onSelectHotspot;
  }, [onSelectHotspot]);

  const preferredRouteId = recommendationData?.recommended_route_id || null;

  const parsedRoutes = useMemo(() => {
    return routes.map((route, index) => ({
      route,
      index,
      parsed: geoJsonToLatLngs(route.geometry),
    }));
  }, [routes]);

  const geometryWarnings = useMemo(() => {
    return parsedRoutes
      .filter((item) => !item.parsed.valid)
      .map((item) => `${item.route.route_name || item.route.route_id}: ${item.parsed.error}`);
  }, [parsedRoutes]);

  const selectedWeatherData = selectedRouteId
    ? weatherByRoute?.[selectedRouteId]?.data
    : null;
  const selectedRiskData = selectedRouteId ? riskByRoute?.[selectedRouteId]?.data : null;

  const etaCheckpoints = useMemo(
    () => buildMapCheckpoints(selectedWeatherData, selectedRiskData),
    [selectedWeatherData, selectedRiskData]
  );

  const mapCheckpoints = useMemo(() => {
    if (viewMode === 'simulation' && Array.isArray(simulationCheckpoints)) {
      return simulationCheckpoints;
    }
    if (viewMode === 'scenario' && Array.isArray(scenarioCheckpoints)) {
      return scenarioCheckpoints;
    }
    if (viewMode === 'exploratory' && Array.isArray(exploratoryCheckpoints)) {
      return exploratoryCheckpoints;
    }
    return etaCheckpoints;
  }, [viewMode, simulationCheckpoints, scenarioCheckpoints, exploratoryCheckpoints, etaCheckpoints]);

  // Initialize Leaflet map once and clean up strictly on unmount.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return undefined;
    }

    const map = L.map(containerRef.current, {
      center: [39.5, -98.35],
      zoom: 4,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer(OSM_TILE_URL, {
      attribution: OSM_ATTRIBUTION,
      maxZoom: 19,
    });

    tileLayer.on('loading', () => setTileStatus('loading'));
    tileLayer.on('load', () => setTileStatus('ready'));
    tileLayer.on('tileerror', () => setTileStatus('error'));
    tileLayer.addTo(map);

    heatmapLayerRef.current = L.layerGroup().addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    endpointsLayerRef.current = L.layerGroup().addTo(map);
    checkpointsLayerRef.current = L.layerGroup().addTo(map);
    hotspotsLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      heatmapLayerRef.current = null;
      routesLayerRef.current = null;
      endpointsLayerRef.current = null;
      checkpointsLayerRef.current = null;
      hotspotsLayerRef.current = null;
    };
  }, []);

  // Render route polylines and origin/destination markers whenever routes or selection change.
  useEffect(() => {
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const endpointsLayer = endpointsLayerRef.current;
    if (!map || !routesLayer || !endpointsLayer) {
      return;
    }

    routesLayer.clearLayers();
    endpointsLayer.clearLayers();

    const nextBoundsByRoute = {};
    const allLatLngs = [];

    // Draw unselected alternatives first so the selected route sits cleanly on top.
    const orderedItems = [...parsedRoutes].sort((a, b) => {
      const aSelected = a.route.route_id === selectedRouteId ? 1 : 0;
      const bSelected = b.route.route_id === selectedRouteId ? 1 : 0;
      return aSelected - bSelected;
    });

    for (const { route, index, parsed } of orderedItems) {
      if (!parsed.valid) {
        continue;
      }

      const isSelected = route.route_id === selectedRouteId;
      if (!isSelected && !showAlternatives) {
        continue;
      }

      const isPreferred = preferredRouteId === route.route_id;
      const style = getRoutePolylineStyle(index, isSelected, isPreferred);
      const polyline = L.polyline(parsed.latLngs, style);

      polyline.bindPopup(
        `<div style="font-size:12px;">
          <strong>${escapeHtml(route.route_name)}</strong> (${escapeHtml(route.route_id)})<br/>
          ${route.distance_miles} mi · ${escapeHtml(formatDuration(route.duration_minutes))}
          ${isPreferred ? '<br/><span style="color:#34d399;font-weight:600;">Preferred Available Route</span>' : ''}
        </div>`,
        { className: 'wr-map-popup' }
      );

      polyline.on('click', () => {
        onSelectRouteRef.current?.(route.route_id);
      });

      polyline.addTo(routesLayer);
      if (isSelected) {
        polyline.bringToFront();
      }

      const routeBounds = polyline.getBounds();
      nextBoundsByRoute[route.route_id] = routeBounds;
      allLatLngs.push(...parsed.latLngs);
    }

    boundsByRouteRef.current = nextBoundsByRoute;
    allBoundsRef.current = allLatLngs.length >= 2 ? L.latLngBounds(allLatLngs) : null;

    // Origin and destination markers from geocoded endpoints or first valid route fallback.
    const selectedItem =
      parsedRoutes.find((item) => item.route.route_id === selectedRouteId && item.parsed.valid) ||
      parsedRoutes.find((item) => item.parsed.valid);

    const origLat = origin?.latitude ?? selectedItem?.parsed.latLngs[0]?.[0];
    const origLon = origin?.longitude ?? selectedItem?.parsed.latLngs[0]?.[1];
    const destLat =
      destination?.latitude ??
      selectedItem?.parsed.latLngs[selectedItem.parsed.latLngs.length - 1]?.[0];
    const destLon =
      destination?.longitude ??
      selectedItem?.parsed.latLngs[selectedItem.parsed.latLngs.length - 1]?.[1];

    if (isValidLatLng(origLat, origLon)) {
      const originMarker = L.marker([origLat, origLon], {
        icon: createEndpointIcon('O', 'background:#10b981;color:#020617;'),
        zIndexOffset: 200,
      });
      originMarker.bindPopup(
        `<div style="font-size:12px;">
          <strong>Origin</strong><br/>
          ${escapeHtml(origin?.location_name || 'Route Origin')}<br/>
          <span style="font-family:monospace;color:#94a3b8;">${origLat}, ${origLon}</span>
        </div>`,
        { className: 'wr-map-popup' }
      );
      originMarker.addTo(endpointsLayer);
    }

    if (isValidLatLng(destLat, destLon)) {
      const destMarker = L.marker([destLat, destLon], {
        icon: createEndpointIcon('D', 'background:#f43f5e;color:#ffffff;'),
        zIndexOffset: 200,
      });
      destMarker.bindPopup(
        `<div style="font-size:12px;">
          <strong>Destination</strong><br/>
          ${escapeHtml(destination?.location_name || 'Route Destination')}<br/>
          <span style="font-family:monospace;color:#94a3b8;">${destLat}, ${destLon}</span>
        </div>`,
        { className: 'wr-map-popup' }
      );
      destMarker.addTo(endpointsLayer);
    }

    // Fit map bounds to the selected route (or all routes as fallback).
    const activeBounds =
      (selectedRouteId && nextBoundsByRoute[selectedRouteId]) || allBoundsRef.current;
    if (activeBounds && activeBounds.isValid()) {
      map.fitBounds(activeBounds, { padding: [36, 36] });
    }
  }, [parsedRoutes, selectedRouteId, showAlternatives, preferredRouteId, origin, destination]);

  // Render weather heatmap halos and valid interpolated corridor spans beneath polylines.
  useEffect(() => {
    const heatmapLayer = heatmapLayerRef.current;
    if (!heatmapLayer) {
      return;
    }

    heatmapLayer.clearLayers();
    if (!heatmapEnabled || !showCheckpoints || mapCheckpoints.length === 0) {
      return;
    }

    const segments = buildHeatmapSegments(mapCheckpoints);
    for (const seg of segments) {
      L.polyline(seg.latLngs, {
        color: seg.color,
        weight: 16,
        opacity: 0.28,
        lineCap: 'round',
        interactive: false,
      }).addTo(heatmapLayer);
    }

    for (const cp of mapCheckpoints) {
      if (!cp.weather?.available || cp.risk_level === 'UNKNOWN') {
        continue;
      }
      L.circleMarker([cp.latitude, cp.longitude], {
        radius: 17,
        fillColor: cp.marker_colors.fill,
        fillOpacity: 0.24,
        stroke: false,
        interactive: false,
      }).addTo(heatmapLayer);
    }
  }, [mapCheckpoints, heatmapEnabled, showCheckpoints]);

  // Render or update weather checkpoint markers in place for smooth 0-48h slider scrubbing.
  useEffect(() => {
    const checkpointsLayer = checkpointsLayerRef.current;
    if (!checkpointsLayer) {
      return;
    }

    if (!showCheckpoints || mapCheckpoints.length === 0) {
      checkpointsLayer.clearLayers();
      checkpointMarkersRef.current = {};
      return;
    }

    const existingKeys = Object.keys(checkpointMarkersRef.current);
    const nextKeys = mapCheckpoints.map((cp) => cp.checkpoint_id);
    const sameMarkerSet =
      existingKeys.length === nextKeys.length &&
      nextKeys.every((id) => Boolean(checkpointMarkersRef.current[id]));

    if (sameMarkerSet) {
      for (const cp of mapCheckpoints) {
        const entry = checkpointMarkersRef.current[cp.checkpoint_id];
        const isActiveCp = cp.checkpoint_id === selectedCheckpointId;
        entry.cp = cp;
        entry.marker.setStyle({
          fillColor: cp.marker_colors.fill,
          color: isActiveCp ? '#ffffff' : cp.marker_colors.stroke,
          weight: isActiveCp ? 2.5 : 1.5,
        });
        entry.marker.setRadius(isActiveCp ? 9 : 7);
        entry.marker.setPopupContent(buildCheckpointPopupHtml(cp));
      }
      return;
    }

    checkpointsLayer.clearLayers();
    checkpointMarkersRef.current = {};

    for (const cp of mapCheckpoints) {
      const isActiveCp = cp.checkpoint_id === selectedCheckpointId;
      const marker = L.circleMarker([cp.latitude, cp.longitude], {
        radius: isActiveCp ? 9 : 7,
        fillColor: cp.marker_colors.fill,
        color: isActiveCp ? '#ffffff' : cp.marker_colors.stroke,
        weight: isActiveCp ? 2.5 : 1.5,
        opacity: 1,
        fillOpacity: 0.92,
      });

      marker.bindPopup(buildCheckpointPopupHtml(cp), { className: 'wr-map-popup' });
      marker.on('click', () => {
        const latestCp = checkpointMarkersRef.current[cp.checkpoint_id]?.cp || cp;
        onSelectCheckpointRef.current?.(latestCp);
      });
      marker.addTo(checkpointsLayer);
      checkpointMarkersRef.current[cp.checkpoint_id] = { marker, cp };
    }
  }, [mapCheckpoints, showCheckpoints, selectedCheckpointId]);

  // Render dedicated HIGH / SEVERE risk hotspot markers and corridor spans.
  useEffect(() => {
    const hotspotsLayer = hotspotsLayerRef.current;
    if (!hotspotsLayer) {
      return;
    }

    hotspotsLayer.clearLayers();
    hotspotMarkersRef.current = {};

    if (!showHotspots || !Array.isArray(hotspots) || hotspots.length === 0) {
      return;
    }

    for (const hotspot of hotspots) {
      const style = getHotspotSeverityStyle(hotspot.severity);
      const isSelected = hotspot.hotspot_id === selectedHotspotId;

      const spanLatLngs = (hotspot.coordinates || [])
        .filter((c) => isValidLatLng(c.latitude, c.longitude))
        .map((c) => [c.latitude, c.longitude]);

      if (spanLatLngs.length >= 2) {
        L.polyline(spanLatLngs, {
          color: style.markerBg,
          weight: isSelected ? 11 : 8,
          opacity: isSelected ? 0.55 : 0.35,
          dashArray: '8, 6',
          interactive: false,
        }).addTo(hotspotsLayer);
      }

      if (isValidLatLng(hotspot.peak_latitude, hotspot.peak_longitude)) {
        const marker = L.marker([hotspot.peak_latitude, hotspot.peak_longitude], {
          icon: createHotspotIcon(hotspot, isSelected),
          zIndexOffset: isSelected ? 450 : 320,
        });
        marker.bindPopup(buildHotspotPopupHtml(hotspot), { className: 'wr-map-popup' });
        marker.on('click', () => {
          onSelectHotspotRef.current?.(hotspot.hotspot_id);
        });
        marker.addTo(hotspotsLayer);
        hotspotMarkersRef.current[hotspot.hotspot_id] = { marker, hotspot, spanLatLngs };
      }
    }
  }, [hotspots, showHotspots, selectedHotspotId]);

  // Pan/zoom map and open popup when user focuses a hotspot from the dashboard panel.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedHotspotId || !showHotspots) {
      return;
    }
    const entry = hotspotMarkersRef.current[selectedHotspotId];
    if (!entry) {
      return;
    }
    if (entry.spanLatLngs.length >= 2) {
      const bounds = L.latLngBounds(entry.spanLatLngs);
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 10 });
      }
    } else {
      map.panTo([entry.hotspot.peak_latitude, entry.hotspot.peak_longitude]);
    }
    entry.marker.openPopup();
  }, [selectedHotspotId, showHotspots]);

  const handleFitSelected = () => {
    const map = mapRef.current;
    const bounds =
      (selectedRouteId && boundsByRouteRef.current[selectedRouteId]) ||
      allBoundsRef.current;
    if (map && bounds && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36] });
    }
  };

  const handleShowAllRoutes = () => {
    const map = mapRef.current;
    if (!showAlternatives) {
      setShowAlternatives(true);
    }
    if (map && allBoundsRef.current && allBoundsRef.current.isValid()) {
      map.fitBounds(allBoundsRef.current, { padding: [36, 36] });
    }
  };

  const handleZoomIn = () => mapRef.current?.zoomIn();
  const handleZoomOut = () => mapRef.current?.zoomOut();

  const selectedRoute = routes.find((r) => r.route_id === selectedRouteId) || routes[0];
  const selectedRec = recommendationData?.ranked_routes?.find(
    (r) => r.route_id === selectedRoute?.route_id
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-900">
            Active: {selectedRoute?.route_name || 'None'}
          </span>
          {selectedRoute && (
            <span className="tabular-nums text-slate-600">
              ({selectedRoute.distance_miles} mi · {formatDuration(selectedRoute.duration_minutes)}
              {selectedRoute.estimated_arrival_time
                ? ` · ETA ${formatEstimatedArrival(selectedRoute.estimated_arrival_time)}`
                : ''}
              )
            </span>
          )}
          {selectedRec && (
            <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
              Rank #{selectedRec.rank} · {selectedRec.recommendation_status}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in map"
            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
          >
            +
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out map"
            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
          >
            −
          </button>
          <button
            type="button"
            onClick={handleFitSelected}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            Fit Selected Route
          </button>
          <button
            type="button"
            onClick={handleShowAllRoutes}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
          >
            Show All Routes
          </button>
          <button
            type="button"
            onClick={() => setShowCheckpoints((v) => !v)}
            aria-pressed={showCheckpoints}
            className={`rounded border px-2.5 py-1 font-medium transition-colors ${
              showCheckpoints
                ? 'border-blue-700 bg-blue-700 text-white hover:bg-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {showCheckpoints ? 'Hide Checkpoints' : 'Show Checkpoints'}
          </button>
          {hotspots.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHotspots((v) => !v)}
              aria-pressed={showHotspots}
              className={`rounded border px-2.5 py-1 font-medium transition-colors ${
                showHotspots
                  ? 'border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {showHotspots
                ? `Hide Hotspots (${hotspots.length})`
                : `Show Hotspots (${hotspots.length})`}
            </button>
          )}
          {routes.length > 1 && (
            <button
              type="button"
              onClick={() => setShowAlternatives((v) => !v)}
              aria-pressed={showAlternatives}
              className={`rounded border px-2.5 py-1 font-medium transition-colors ${
                showAlternatives
                  ? 'border-slate-700 bg-slate-700 text-white hover:bg-slate-800'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {showAlternatives ? 'Hide Alternatives' : 'Show Alternatives'}
            </button>
          )}
        </div>
      </div>

      {tileStatus === 'error' && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800"
        >
          OpenStreetMap base tiles could not be loaded (network or tile-server restriction).
          Route polylines and weather checkpoints remain interactive.
        </div>
      )}

      {geometryWarnings.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
        >
          Some route geometries could not be rendered: {geometryWarnings.join('; ')}
        </div>
      )}

      <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
        {tileStatus === 'loading' && (
          <div className="pointer-events-none absolute right-3 top-3 z-[400] rounded border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-medium text-slate-700 shadow-xs">
            Loading map tiles...
          </div>
        )}
        <div
          ref={containerRef}
          className="h-[340px] w-full sm:h-[430px]"
          aria-label="Interactive route and weather checkpoint map"
        />
      </div>

      {mapCheckpoints.length === 0 && (
        <p className="text-xs text-slate-600">
          No checkpoint markers loaded for {selectedRoute?.route_name || 'this route'} yet.
          Click <span className="font-semibold text-slate-800">Load Weather Checkpoints</span>{' '}
          or <span className="font-semibold text-slate-800">Evaluate Route Recommendations</span>{' '}
          to plot weather checkpoints along the corridor.
        </p>
      )}
    </div>
  );
}
