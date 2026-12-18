"""Configurable thresholds and weights for weather-data confidence assessment."""

from copy import deepcopy

from django.conf import settings

CONFIDENCE_DISCLAIMER = (
    'Weather-data confidence measures forecast availability, field completeness, '
    'timestamp alignment, and data freshness. It does NOT measure route safety, '
    'guarantee meteorological accuracy, or replace official road advisories.'
)

DEFAULT_CONFIDENCE_CONFIG = {
    'bands': {
        'HIGH': (80, 100),
        'MODERATE': (50, 79),
        'LOW': (1, 49),
    },
    'weights': {
        'completeness': 0.45,
        'time_alignment': 0.35,
        'freshness': 0.20,
    },
    'core_fields': (
        'temperature_c',
        'humidity_percent',
        'wind_speed_kmh',
        'wind_gusts_kmh',
        'precipitation_mm',
        'rain_mm',
        'snowfall_cm',
        'weather_code',
    ),
    'optional_fields': ('visibility_m',),
    # (max_abs_offset_minutes, component_score)
    'time_alignment_steps_minutes': (
        (15.0, 100.0),
        (30.0, 85.0),
        (60.0, 65.0),
        (120.0, 35.0),
    ),
    'max_time_offset_fallback_score': 10.0,
    # (max_age_hours, component_score)
    'freshness_steps_hours': (
        (1.0, 100.0),
        (6.0, 85.0),
        (24.0, 60.0),
        (48.0, 30.0),
    ),
    'very_stale_score': 10.0,
    'stale_age_threshold_hours': 24.0,
    'unknown_age_penalty': 8.0,
    'stale_fallback_penalty': 12.0,
    'missing_forecast_time_score': 0.0,
    'simulated_override_penalty': 15.0,
    'min_route_sufficiency_percentage': 50.0,
}


def get_confidence_config():
    """Return weather-data confidence configuration merged with Django settings overrides."""
    config = deepcopy(DEFAULT_CONFIDENCE_CONFIG)
    overrides = getattr(settings, 'WEATHERROUTE_CONFIDENCE_CONFIG', None)
    if isinstance(overrides, dict):
        for key, value in overrides.items():
            if isinstance(value, dict) and isinstance(config.get(key), dict):
                config[key].update(value)
            else:
                config[key] = deepcopy(value)
    return config


def classify_confidence_score(score, config=None):
    """Classify 1..100 confidence score into HIGH, MODERATE, LOW, or UNAVAILABLE."""
    if score is None:
        return 'UNAVAILABLE'

    cfg = config or get_confidence_config()
    rounded = max(1, min(100, int(round(score))))
    bands = cfg.get('bands', DEFAULT_CONFIDENCE_CONFIG['bands'])
    for label in ('HIGH', 'MODERATE', 'LOW'):
        low, high = bands[label]
        if low <= rounded <= high:
            return label
    return 'LOW' if rounded < 50 else 'HIGH'
