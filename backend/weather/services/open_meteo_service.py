"""Open-Meteo Forecast API client with validation and Django caching."""

import math
from datetime import datetime, timezone

import requests
from django.conf import settings
from django.core.cache import cache

from weather.exceptions import (
    InvalidCoordinatesError,
    MalformedWeatherResponseError,
    WeatherRateLimitError,
    WeatherServiceUnavailableError,
    WeatherTimeoutError,
)

DEFAULT_OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'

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


def _build_cache_key(latitude, longitude):
    # ~110 m spatial key avoids duplicate Open-Meteo requests for identical/adjacent points.
    return f'open_meteo:forecast:v1:{round(latitude, 3)}:{round(longitude, 3)}'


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


def fetch_hourly_forecast(latitude, longitude, use_cache=True):
    """
    Fetch hourly forecast data from Open-Meteo for the specified coordinates.

    Uses UTC timestamps and Django cache to avoid redundant API calls.
    """
    lat, lon = validate_lat_lon(latitude, longitude)
    cache_key = _build_cache_key(lat, lon)

    if use_cache:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    url = getattr(settings, 'OPEN_METEO_FORECAST_URL', DEFAULT_OPEN_METEO_URL)
    timeout = getattr(settings, 'OPEN_METEO_TIMEOUT_SECONDS', 10)
    cache_ttl = getattr(settings, 'OPEN_METEO_CACHE_TTL_SECONDS', 900)

    params = {
        'latitude': lat,
        'longitude': lon,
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

    validated = _validate_forecast_payload(payload)
    if 'weatherroute_meta' not in validated:
        validated = {
            **validated,
            'weatherroute_meta': {
                'data_source': 'Open-Meteo Forecast API',
                'fetched_at': datetime.now(timezone.utc).isoformat(),
            },
        }

    if use_cache and cache_ttl > 0:
        cache.set(cache_key, validated, timeout=cache_ttl)

    return validated
