"""Configurable decision rules, exposure thresholds, and status criteria."""

from copy import deepcopy

from django.conf import settings

DEFAULT_RECOMMENDATION_CONFIG = {
    'thresholds': {
        # Severe exposure miles allowed for RECOMMENDED status (0.0 = zero severe exposure)
        'max_recommended_severe_exposure_miles': 0.0,
        # High-risk exposure miles above which RECOMMENDED downgrades to CONDITIONAL
        'max_recommended_high_exposure_miles': 15.0,
        # Minimum percentage of route distance with known weather for RECOMMENDED
        'min_recommended_weather_coverage_pct': 80.0,
        # Minimum percentage of route distance with known weather for CONDITIONAL (else NO_RECOMMENDATION)
        'min_conditional_weather_coverage_pct': 50.0,
        # Maximum average available risk score for RECOMMENDED status
        'max_recommended_average_risk_score': 49.0,
    },
    # Weights used to compute overall weather-risk exposure index (miles * severity weight)
    'exposure_weights': {
        'SEVERE': 4.0,
        'HIGH': 2.5,
        'MODERATE': 1.0,
        'LOW': 0.0,
    },
    'departure_advisor': {
        'default_offsets': [0, 1, 2, 4, 6, 12],
        'max_offset_hours': 72,
    },
}


def get_recommendation_config():
    """Return active recommendation configuration, allowing settings overrides."""
    config = deepcopy(DEFAULT_RECOMMENDATION_CONFIG)
    custom = getattr(settings, 'RECOMMENDATIONS_CONFIG', None)
    if isinstance(custom, dict):
        for key, value in custom.items():
            if isinstance(value, dict) and isinstance(config.get(key), dict):
                config[key].update(value)
            else:
                config[key] = value
    return config
