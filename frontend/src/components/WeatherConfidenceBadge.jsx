import { getConfidenceStyle } from '../utils/intelligenceUtils';

/**
 * Compact badge communicating weather-data reliability independently from route risk.
 */
export default function WeatherConfidenceBadge({
  confidenceLevel = 'UNAVAILABLE',
  confidenceScore = null,
  compact = false,
}) {
  const style = getConfidenceStyle(confidenceLevel);

  return (
    <span
      title="Weather-data confidence measures forecast completeness and freshness, not road safety."
      className={`inline-flex items-center gap-1 rounded-full border font-semibold ${style.badge} ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      }`}
    >
      <span>Data Confidence: {confidenceLevel}</span>
      {confidenceScore !== null && confidenceScore !== undefined && (
        <span className="font-mono">({confidenceScore}/100)</span>
      )}
    </span>
  );
}
