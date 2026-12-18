"""Open-Meteo Forecast API client with coordinate batching, persistent cache, cooldown, and stale fallback."""

import logging
import math
from copy import deepcopy
from datetime import datetime, timezone

import requests
from django.conf import settings
from django.core.cache import cache

from weather.exceptions import (
    InvalidCoordinatesError,
    MalformedWeatherResponseError,
    WeatherError,
    WeatherRateLimitError,
    WeatherServiceUnavailableError,
    WeatherTimeoutError,
)

logger = logging.getLogger(__name__)

DEFAULT_OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
DEFAULT_BATCH_SIZE = 25
DEFAULT_CACHE_TTL_SECONDS = 1800
DEFAULT_STALE_TTL_SECONDS = 21600
DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS = 60
RATE_LIMIT_COOLDOWN_CACHE_KEY = 'open_meteo:cooldown:v1'

HOURLY_VARIABLES = (
    'temperature_2m',
    'relative_humidity_2m',
    'wind_speed_10m',
    'wind_gusts_10m',
    'precipitation',
    'rain',
    'snowfall',
    'weather_code',
    'visibility',
)

WMO_WEATHER_DESCRIPTIONS = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    56: 'Light freezing drizzle',
    57: 'Dense freezing drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snowfall',
    73: 'Moderate snowfall',
    75: 'Heavy snowfall',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail',
}


def validate_lat_lon(latitude, longitude):
    """Validate geographic coordinates and return rounded float pair."""
    if isinstance(latitude, bool) or isinstance(longitude, bool):
        raise InvalidCoordinatesError('Latitude and longitude must be numeric values.')

    if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
        raise InvalidCoordinatesError('Latitude and longitude must be numeric values.')

    lat = float(latitude)
    lon = float(longitude)

    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise InvalidCoordinatesError('Latitude and longitude must be finite numbers.')

    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise InvalidCoordinatesError(
            'Coordinates are out of bounds (latitude: -90..90, longitude: -180..180).'
        )

    return round(lat, 6), round(lon, 6)


def describe_weather_code(weather_code):
    """Return human-readable WMO weather description for a numeric weather code."""
    if weather_code is None or isinstance(weather_code, bool):
        return None
    try:
        code_int = int(weather_code)
    except (TypeError, ValueError):
        return None
    return WMO_WEATHER_DESCRIPTIONS.get(code_int, f'WMO code {code_int}')


def quantize_coordinate(latitude, longitude):
    """Validate coordinates and return the canonical cache/batch bucket key (lat_3dp, lon_3dp)."""
    lat, lon = validate_lat_lon(latitude, longitude)
    return round(lat, 3), round(lon, 3)


def _build_cache_key(latitude, longitude):
    # ~110 m spatial key avoids duplicate Open-Meteo requests for identical/adjacent points.
    q_lat, q_lon = round(latitude, 3), round(longitude, 3)
    return f'open_meteo:forecast:v1:{q_lat}:{q_lon}'


def _build_stale_cache_key(latitude, longitude):
    q_lat, q_lon = round(latitude, 3), round(longitude, 3)
    return f'open_meteo:forecast:stale:v1:{q_lat}:{q_lon}'


def _validate_forecast_payload(payload):
    if not isinstance(payload, dict):
        raise MalformedWeatherResponseError()

    if payload.get('error') is True:
        reason = payload.get('reason') or 'Open-Meteo returned an error response.'
        raise WeatherServiceUnavailableError(str(reason))

    hourly = payload.get('hourly')
    if not isinstance(hourly, dict):
        raise MalformedWeatherResponseError('Open-Meteo response is missing hourly forecast data.')

    times = hourly.get('time')
    if not isinstance(times, list) or not times:
        raise MalformedWeatherResponseError('Open-Meteo hourly forecast contains no timestamps.')

    return payload


def _parse_iso_utc(raw_value):
    if not isinstance(raw_value, str) or not raw_value.strip():
        return None
    normalized = raw_value.strip()
    if normalized.endswith('Z'):
        normalized = normalized[:-1] + '+00:00'
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _attach_fresh_metadata(payload, fetched_at_iso=None):
    validated = _validate_forecast_payload(payload)
    meta = dict(validated.get('weatherroute_meta') or {})
    meta.setdefault('data_source', 'Open-Meteo Forecast API')
    meta.setdefault('fetched_at', fetched_at_iso or datetime.now(timezone.utc).isoformat())
    meta['is_stale_fallback'] = False
    return {
        **validated,
        'weatherroute_meta': meta,
    }


def _build_stale_fallback_payload(cached_payload, stale_reason, max_stale_seconds):
    if not isinstance(cached_payload, dict):
        return None

    try:
        validated = _validate_forecast_payload(cached_payload)
    except WeatherError:
        return None

    existing_meta = validated.get('weatherroute_meta') if isinstance(validated.get('weatherroute_meta'), dict) else {}
    fetched_at_raw = existing_meta.get('fetched_at')
    fetched_at_dt = _parse_iso_utc(fetched_at_raw)
    if fetched_at_dt is not None:
        age_seconds = (datetime.now(timezone.utc) - fetched_at_dt).total_seconds()
        if max_stale_seconds > 0 and age_seconds > max_stale_seconds:
            return None

    stale_copy = deepcopy(validated)
    stale_meta = dict(existing_meta)
    stale_meta['data_source'] = 'Open-Meteo Forecast API (Stale Fallback Cache)'
    stale_meta['is_stale_fallback'] = True
    if fetched_at_raw:
        stale_meta['fetched_at'] = fetched_at_raw
    if stale_reason:
        stale_meta['stale_reason'] = stale_reason
    stale_copy['weatherroute_meta'] = stale_meta
    return stale_copy


def _resolve_stale_reason(exc):
    if isinstance(exc, WeatherRateLimitError):
        return 'Open-Meteo rate limit temporarily exceeded; using bounded stale cached forecast.'
    if isinstance(exc, WeatherTimeoutError):
        return 'Open-Meteo request timed out; using bounded stale cached forecast.'
    return 'Open-Meteo service temporarily unavailable; using bounded stale cached forecast.'


def _chunk_items(items, chunk_size):
    for idx in range(0, len(items), chunk_size):
        yield items[idx : idx + chunk_size]


def _extract_chunk_payloads(raw_payload, chunk):
    if len(chunk) == 1:
        if isinstance(raw_payload, list):
            if len(raw_payload) != 1:
                raise MalformedWeatherResponseError(
                    'Open-Meteo returned an unexpected number of forecast payloads.'
                )
            return [_validate_forecast_payload(raw_payload[0])]
        return [_validate_forecast_payload(raw_payload)]

    if isinstance(raw_payload, dict):
        if raw_payload.get('error') is True:
            _validate_forecast_payload(raw_payload)
        raise MalformedWeatherResponseError(
            'Open-Meteo multi-coordinate response did not return a forecast list.'
        )

    if not isinstance(raw_payload, list) or len(raw_payload) != len(chunk):
        raise MalformedWeatherResponseError(
            'Open-Meteo multi-coordinate response length did not match requested coordinates.'
        )

    return [_validate_forecast_payload(item) for item in raw_payload]


def _request_open_meteo_chunk(chunk):
    url = getattr(settings, 'OPEN_METEO_FORECAST_URL', DEFAULT_OPEN_METEO_URL)
    timeout = getattr(settings, 'OPEN_METEO_TIMEOUT_SECONDS', 10)

    if len(chunk) == 1:
        lat_param = chunk[0]['lat']
        lon_param = chunk[0]['lon']
    else:
        lat_param = ','.join(str(item['lat']) for item in chunk)
        lon_param = ','.join(str(item['lon']) for item in chunk)

    params = {
        'latitude': lat_param,
        'longitude': lon_param,
        'hourly': ','.join(HOURLY_VARIABLES),
        'timezone': 'UTC',
        'forecast_days': 7,
        'wind_speed_unit': 'kmh',
        'precipitation_unit': 'mm',
    }

    try:
        response = requests.get(url, params=params, timeout=timeout)
    except requests.Timeout as exc:
        raise WeatherTimeoutError() from exc
    except requests.RequestException as exc:
        raise WeatherServiceUnavailableError(
            'Network error occurred while contacting Open-Meteo.'
        ) from exc

    if response.status_code == 429:
        raise WeatherRateLimitError()

    if response.status_code >= 500:
        raise WeatherServiceUnavailableError('Open-Meteo service is temporarily unavailable.')

    try:
        payload = response.json()
    except ValueError as exc:
        raise MalformedWeatherResponseError() from exc

    if response.status_code >= 400:
        reason = payload.get('reason') if isinstance(payload, dict) else None
        raise WeatherServiceUnavailableError(
            str(reason) if reason else f'Open-Meteo rejected request ({response.status_code}).'
        )

    return _extract_chunk_payloads(payload, chunk)


def _apply_stale_fallback_for_buckets(buckets, error_exc, allow_stale_fallback, max_stale_seconds):
    resolved = {}
    failed = {}
    is_eligible_error = isinstance(
        error_exc,
        (WeatherRateLimitError, WeatherTimeoutError, WeatherServiceUnavailableError),
    )

    stale_map = {}
    if allow_stale_fallback and is_eligible_error and buckets:
        stale_keys = [item['stale_key'] for item in buckets]
        raw_stale = cache.get_many(stale_keys)
        if isinstance(raw_stale, dict):
            stale_map = raw_stale

    stale_reason = _resolve_stale_reason(error_exc)
    for item in buckets:
        raw_cached = stale_map.get(item['stale_key'])
        stale_payload = (
            _build_stale_fallback_payload(
                raw_cached,
                stale_reason=stale_reason,
                max_stale_seconds=max_stale_seconds,
            )
            if raw_cached is not None
            else None
        )
        if stale_payload is not None:
            resolved[item['qkey']] = stale_payload
        else:
            failed[item['qkey']] = error_exc

    return resolved, failed


def fetch_hourly_forecasts_batch_with_errors(
    coordinates,
    use_cache=True,
    allow_stale_fallback=True,
):
    """
    Fetch Open-Meteo hourly forecasts for multiple coordinates with deduplication,
    persistent caching, bounded batch chunking, cooldown awareness, and explicit
    bounded stale fallback.

    Returns {'forecasts': {(q_lat, q_lon): payload}, 'errors': {(q_lat, q_lon): WeatherError}}.
    """
    if not coordinates:
        return {'forecasts': {}, 'errors': {}}

    deduped = {}
    for raw_lat, raw_lon in coordinates:
        lat, lon = validate_lat_lon(raw_lat, raw_lon)
        qkey = (round(lat, 3), round(lon, 3))
        if qkey not in deduped:
            deduped[qkey] = {
                'qkey': qkey,
                'lat': lat,
                'lon': lon,
                'fresh_key': _build_cache_key(lat, lon),
                'stale_key': _build_stale_cache_key(lat, lon),
            }

    cache_ttl = getattr(settings, 'OPEN_METEO_CACHE_TTL_SECONDS', DEFAULT_CACHE_TTL_SECONDS)
    stale_ttl = getattr(settings, 'OPEN_METEO_STALE_TTL_SECONDS', DEFAULT_STALE_TTL_SECONDS)
    cooldown_seconds = getattr(
        settings,
        'OPEN_METEO_RATE_LIMIT_COOLDOWN_SECONDS',
        DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS,
    )
    batch_size = max(1, min(50, int(getattr(settings, 'OPEN_METEO_BATCH_SIZE', DEFAULT_BATCH_SIZE))))

    forecasts = {}
    errors = {}
    missing_buckets = []

    if use_cache:
        fresh_keys = [item['fresh_key'] for item in deduped.values()]
        fresh_hits = cache.get_many(fresh_keys)
        if not isinstance(fresh_hits, dict):
            fresh_hits = {}

        for item in deduped.values():
            cached_payload = fresh_hits.get(item['fresh_key'])
            if cached_payload is not None:
                forecasts[item['qkey']] = cached_payload
            else:
                missing_buckets.append(item)
    else:
        missing_buckets = list(deduped.values())

    if not missing_buckets:
        return {'forecasts': forecasts, 'errors': errors}

    if cooldown_seconds > 0 and cache.get(RATE_LIMIT_COOLDOWN_CACHE_KEY):
        logger.warning(
            'Open-Meteo rate-limit cooldown active; skipping upstream request for %s coordinates.',
            len(missing_buckets),
        )
        cooldown_exc = WeatherRateLimitError(
            'Open-Meteo rate limit cooldown is active. Please wait briefly and try again.'
        )
        stale_hits, failed = _apply_stale_fallback_for_buckets(
            missing_buckets,
            cooldown_exc,
            allow_stale_fallback=allow_stale_fallback,
            max_stale_seconds=stale_ttl,
        )
        forecasts.update(stale_hits)
        errors.update(failed)
        return {'forecasts': forecasts, 'errors': errors}

    chunks = list(_chunk_items(missing_buckets, batch_size))
    for chunk_idx, chunk in enumerate(chunks):
        try:
            validated_list = _request_open_meteo_chunk(chunk)
        except WeatherRateLimitError as exc:
            if cooldown_seconds > 0:
                cache.set(
                    RATE_LIMIT_COOLDOWN_CACHE_KEY,
                    {'triggered_at': datetime.now(timezone.utc).isoformat()},
                    timeout=cooldown_seconds,
                )
            remaining_buckets = [item for rem in chunks[chunk_idx:] for item in rem]
            stale_hits, failed = _apply_stale_fallback_for_buckets(
                remaining_buckets,
                exc,
                allow_stale_fallback=allow_stale_fallback,
                max_stale_seconds=stale_ttl,
            )
            forecasts.update(stale_hits)
            errors.update(failed)
            break
        except WeatherError as exc:
            stale_hits, failed = _apply_stale_fallback_for_buckets(
                chunk,
                exc,
                allow_stale_fallback=allow_stale_fallback,
                max_stale_seconds=stale_ttl,
            )
            forecasts.update(stale_hits)
            errors.update(failed)
            continue

        now_iso = datetime.now(timezone.utc).isoformat()
        fresh_to_cache = {}
        stale_to_cache = {}
        for item, validated_payload in zip(chunk, validated_list):
            enriched = _attach_fresh_metadata(validated_payload, fetched_at_iso=now_iso)
            forecasts[item['qkey']] = enriched
            fresh_to_cache[item['fresh_key']] = enriched
            stale_to_cache[item['stale_key']] = enriched

        if use_cache:
            if cache_ttl > 0 and fresh_to_cache:
                cache.set_many(fresh_to_cache, timeout=cache_ttl)
            if stale_ttl > 0 and stale_to_cache:
                cache.set_many(stale_to_cache, timeout=max(stale_ttl, cache_ttl))

    return {'forecasts': forecasts, 'errors': errors}


def fetch_hourly_forecasts_batch(coordinates, use_cache=True, allow_stale_fallback=True):
    """
    Fetch Open-Meteo hourly forecasts for multiple coordinates and return a dict keyed by
    quantized (lat_3dp, lon_3dp). Raises the first WeatherError if any coordinate fails
    without a bounded stale fallback.
    """
    batch_result = fetch_hourly_forecasts_batch_with_errors(
        coordinates,
        use_cache=use_cache,
        allow_stale_fallback=allow_stale_fallback,
    )
    if batch_result['errors']:
        raise next(iter(batch_result['errors'].values()))
    return batch_result['forecasts']


def fetch_hourly_forecast(latitude, longitude, use_cache=True, allow_stale_fallback=True):
    """
    Fetch hourly forecast data from Open-Meteo for the specified coordinates.

    Backward-compatible single-coordinate wrapper over the batched forecast client.
    """
    qkey = quantize_coordinate(latitude, longitude)
    batch = fetch_hourly_forecasts_batch(
        [(latitude, longitude)],
        use_cache=use_cache,
        allow_stale_fallback=allow_stale_fallback,
    )
    return batch[qkey]
