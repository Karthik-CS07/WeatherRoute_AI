import { getHotspotSeverityStyle } from '../utils/intelligenceUtils';
import HotspotSummary from './HotspotSummary';
import WeatherConfidencePanel from './WeatherConfidencePanel';

function formatWeatherMetricList(metrics) {
  if (!metrics || typeof metrics !== 'object') {
    return [];
  }
  const items = [];
  if (metrics.max_wind_speed_kmh !== undefined) {
    items.push(`Max Wind: ${metrics.max_wind_speed_kmh} km/h`);
  }
  if (metrics.max_wind_gusts_kmh !== undefined) {
    items.push(`Max Gusts: ${metrics.max_wind_gusts_kmh} km/h`);
  }
  if (metrics.max_rain_mm !== undefined && metrics.max_rain_mm > 0) {
    items.push(`Max Rain: ${metrics.max_rain_mm} mm/h`);
  } else if (metrics.max_precipitation_mm !== undefined && metrics.max_precipitation_mm > 0) {
    items.push(`Max Precip: ${metrics.max_precipitation_mm} mm/h`);
  }
  if (metrics.max_snowfall_cm !== undefined && metrics.max_snowfall_cm > 0) {
    items.push(`Max Snow: ${metrics.max_snowfall_cm} cm/h`);
  }
  if (metrics.min_visibility_m !== undefined) {
    items.push(`Min Visibility: ${(metrics.min_visibility_m / 1000).toFixed(1)} km`);
  }
  return items;
}

/**
 * Interactive Phase 11 panel displaying concentrated HIGH/SEVERE hotspots and
 * independent weather-data confidence for the selected route and active scenario mode.
 */
export default function RiskHotspotPanel({
  route,
  intelligence,
  selectedHotspotId,
  onSelectHotspot,
}) {
  if (!route) {
    return null;
  }

  const { modeLabel, hotspots = [], hotspotSummary, weatherConfidence } = intelligence || {};
  const selectedHotspot = hotspots.find((h) => h.hotspot_id === selectedHotspotId) || null;

  return (
    <section
      className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 sm:p-6"
      aria-label="Risk hotspot intelligence and weather data confidence"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
            Risk Hotspot Intelligence & Data Confidence
          </p>
          <h3 className="mt-1 text-base font-semibold text-white">
            {route.route_name} ({route.distance_miles} mi)
          </h3>
        </div>

        <span className="inline-flex w-fit rounded-full border border-slate-700 bg-slate-950/80 px-3 py-1 text-[11px] font-medium text-slate-300">
          Active View: {modeLabel || 'Original ETA-Based Assessment'}
        </span>
      </div>

      {!hotspotSummary && !weatherConfidence ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
          Load weather checkpoints, run risk assessment, or evaluate route recommendations for{' '}
          <span className="font-medium text-slate-200">{route.route_name}</span> to detect
          concentrated HIGH/SEVERE risk hotspots and inspect weather-data confidence.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <HotspotSummary hotspotSummary={hotspotSummary} modeLabel={modeLabel} />
            <WeatherConfidencePanel confidence={weatherConfidence} modeLabel={modeLabel} />
          </div>

          {hotspots.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-slate-200">
                Detected Route Hotspots ({hotspots.length}) — Click a hotspot to focus on the map
              </p>

              <div className="grid gap-3 md:grid-cols-2">
                {hotspots.map((hotspot) => {
                  const style = getHotspotSeverityStyle(hotspot.severity);
                  const isSelected = hotspot.hotspot_id === selectedHotspotId;
                  const metricTags = formatWeatherMetricList(hotspot.weather_metrics);

                  return (
                    <button
                      key={hotspot.hotspot_id}
                      type="button"
                      onClick={() =>
                        onSelectHotspot?.(isSelected ? null : hotspot.hotspot_id)
                      }
                      aria-pressed={isSelected}
                      className={`w-full rounded-xl border p-4 text-left text-xs transition ${
                        isSelected
                          ? `${style.card} ring-2 ring-sky-400`
                          : `${style.card} hover:border-slate-500`
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          Hotspot #{hotspot.hotspot_order} ·{' '}
                          {hotspot.start_distance_miles === hotspot.end_distance_miles
                            ? `${hotspot.start_distance_miles} mi`
                            : `${hotspot.start_distance_miles}–${hotspot.end_distance_miles} mi`}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${style.badge}`}
                        >
                          {hotspot.severity} ({hotspot.peak_risk_score}/100 Peak)
                        </span>
                      </div>

                      <p className="mt-2 text-slate-200">{hotspot.explanation}</p>

                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-slate-300">
                        <span className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5">
                          Checkpoints: {hotspot.checkpoint_ids.join(', ')}
                        </span>
                        <span className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5">
                          {hotspot.affected_distance_supported
                            ? `Span: ${hotspot.affected_distance_miles} mi`
                            : 'Point Hotspot (1 checkpoint)'}
                        </span>
                        {metricTags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded border border-slate-700 bg-slate-950/70 px-2 py-0.5"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedHotspot && (
                <div
                  className="space-y-2 rounded-xl border border-sky-500/40 bg-slate-950/80 p-4 text-xs"
                  aria-label="Selected hotspot breakdown"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sky-300">
                      Focused Hotspot #{selectedHotspot.hotspot_order} Details (Peak:{' '}
                      {selectedHotspot.peak_checkpoint_id} at {selectedHotspot.peak_distance_miles}{' '}
                      mi)
                    </p>
                    <button
                      type="button"
                      onClick={() => onSelectHotspot?.(null)}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      Clear Focus
                    </button>
                  </div>
                  {selectedHotspot.contributing_factors?.length > 0 && (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {selectedHotspot.contributing_factors.map((factor) => (
                        <div
                          key={factor.factor}
                          className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                        >
                          <p className="font-semibold text-white">
                            {factor.label}: {factor.peak_score}/100 ({factor.risk_level})
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">{factor.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
