/**
 * Convert an HTML datetime-local string (e.g. "2026-12-17T08:00")
 * into an ISO 8601 timestamp preserving the user's local timezone offset.
 */
export function toIsoWithLocalOffset(localDateTimeValue) {
  if (!localDateTimeValue || !localDateTimeValue.trim()) {
    return null;
  }

  const parsed = new Date(localDateTimeValue);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const offsetMinutes = -parsed.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absMinutes = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absMinutes / 60)).padStart(2, '0');
  const offsetMins = String(absMinutes % 60).padStart(2, '0');

  const base =
    localDateTimeValue.length === 16 ? `${localDateTimeValue}:00` : localDateTimeValue;
  return `${base}${sign}${offsetHours}:${offsetMins}`;
}

/**
 * Format duration in minutes into a readable hours/minutes label.
 */
export function formatDuration(durationMinutes) {
  if (typeof durationMinutes !== 'number' || Number.isNaN(durationMinutes)) {
    return '—';
  }

  const totalMinutes = Math.round(durationMinutes);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }
  return `${hours}h ${String(minutes).padStart(2, '0')}m (${totalMinutes} min)`;
}

/**
 * Format an ISO 8601 ETA timestamp into a readable local date/time string.
 */
export function formatEstimatedArrival(isoTimestamp) {
  if (!isoTimestamp) {
    return null;
  }

  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }

  return parsed.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}
