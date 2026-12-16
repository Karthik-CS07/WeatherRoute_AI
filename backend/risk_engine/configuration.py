"""Configurable thresholds, weights, and load profile rules for risk_engine."""

from copy import deepcopy

from django.conf import settings

RISK_LEVEL_BANDS = (
    (0, 24, 'LOW'),
    (25, 49, 'MODERATE'),
    (50, 74, 'HIGH'),
    (75, 100, 'SEVERE'),
)

DEFAULT_LOAD_PROFILE = 'STANDARD_TRUCK'

DEFAULT_HOTSPOT_CONFIG = {
    'qualifying_risk_levels': ('HIGH', 'SEVERE'),
    # Allows adjacent 10-, 25-, or 50-mile sampled checkpoints in the same corridor cluster to group.
    'max_grouping_gap_miles': 55.0,
    'require_contiguous_elevated': True,
}

DEFAULT_RISK_CONFIG = {
    'thresholds': {
        'LOW': (0, 24),
        'MODERATE': (25, 49),
        'HIGH': (50, 74),
        'SEVERE': (75, 100),
    },
    'weights': {
        'wind': 0.35,
        'rain': 0.30,
        'snow': 0.25,
        'visibility': 0.10,
    },
    'wind': {
        # (speed_kmh, base_score)
        'sustained_breakpoints': [
            (0.0, 0.0),
            (15.0, 10.0),
            (30.0, 30.0),
            (50.0, 60.0),
            (70.0, 85.0),
            (90.0, 100.0),
        ],
        # (gust_kmh, base_score)
        'gust_breakpoints': [
            (0.0, 0.0),
            (25.0, 10.0),
            (45.0, 30.0),
            (65.0, 60.0),
            (85.0, 85.0),
            (110.0, 100.0),
        ],
        'sustained_blend': 0.55,
        'gust_blend': 0.45,
    },
    'rain': {
        # (mm_per_hour, base_score)
        'breakpoints': [
            (0.0, 0.0),
            (0.5, 12.0),
            (2.5, 32.0),
            (7.5, 60.0),
            (15.0, 85.0),
            (30.0, 100.0),
        ],
    },
    'snow': {
        # (cm_per_hour, base_score)
        'breakpoints': [
            (0.0, 0.0),
            (0.2, 18.0),
            (1.0, 42.0),
            (2.5, 68.0),
            (5.0, 88.0),
            (10.0, 100.0),
        ],
    },
    'visibility': {
        # (visibility_meters, base_score) descending visibility -> ascending risk
        'breakpoints': [
            (20000.0, 0.0),
            (10000.0, 8.0),
            (5000.0, 28.0),
            (2000.0, 55.0),
            (800.0, 80.0),
            (200.0, 100.0),
        ],
    },
    'load_profiles': {
        'STANDARD_TRUCK': {
            'label': 'Standard Truck',
            'description': 'Baseline commercial tractor-trailer with standard freight load.',
            'wind_multiplier': 1.0,
            'gust_multiplier': 1.0,
            'rain_multiplier': 1.0,
            'snow_multiplier': 1.0,
            'visibility_multiplier': 1.0,
        },
        'EMPTY_OR_LIGHT_LOAD': {
            'label': 'Empty / Light Load',
            'description': (
                'Lower trailer mass increases crosswind and gust instability without '
                'increasing wet-braking demand.'
            ),
            'wind_multiplier': 1.25,
            'gust_multiplier': 1.15,
            'rain_multiplier': 1.0,
            'snow_multiplier': 1.0,
            'visibility_multiplier': 1.0,
        },
        'HEAVY_LOAD': {
            'label': 'Heavy Load',
            'description': (
                'Higher mass demands modestly greater wet/snow braking caution while '
                'slightly reducing light-trailer wind blowover sensitivity.'
            ),
            'wind_multiplier': 0.90,
            'gust_multiplier': 0.95,
            'rain_multiplier': 1.10,
            'snow_multiplier': 1.15,
            'visibility_multiplier': 1.0,
        },
        'HIGH_PROFILE_CARGO': {
            'label': 'High-Profile Cargo',
            'description': (
                'Tall or high-surface-area trailer/cargo increases aerodynamic wind and '
                'gust exposure.'
            ),
            'wind_multiplier': 1.30,
            'gust_multiplier': 1.20,
            'rain_multiplier': 1.0,
            'snow_multiplier': 1.0,
            'visibility_multiplier': 1.0,
        },
    },
}


def get_risk_config():
    """Return active risk scoring configuration, allowing settings overrides."""
    config = deepcopy(DEFAULT_RISK_CONFIG)
    custom = getattr(settings, 'RISK_ENGINE_CONFIG', None)
    if isinstance(custom, dict):
        for key, value in custom.items():
            if isinstance(value, dict) and isinstance(config.get(key), dict):
                config[key].update(value)
            else:
                config[key] = value
    return config


def get_hotspot_config():
    """Return active hotspot grouping configuration, allowing settings overrides."""
    config = deepcopy(DEFAULT_HOTSPOT_CONFIG)
    custom = getattr(settings, 'WEATHERROUTE_HOTSPOT_CONFIG', None)
    if isinstance(custom, dict):
        config.update(custom)
    return config


def clamp_score(value):
    """Clamp and round a numeric risk score into integer range 0..100."""
    return max(0, min(100, int(round(float(value)))))


def classify_risk_score(score, config=None):
    """Map a numeric 0..100 score to LOW, MODERATE, HIGH, SEVERE, or UNKNOWN."""
    if score is None:
        return 'UNKNOWN'

    cfg = config or get_risk_config()
    clamped = clamp_score(score)
    thresholds = cfg.get('thresholds', DEFAULT_RISK_CONFIG['thresholds'])

    for level in ('LOW', 'MODERATE', 'HIGH', 'SEVERE'):
        low, high = thresholds[level]
        if low <= clamped <= high:
            return level

    return 'SEVERE' if clamped >= 75 else 'LOW'


def interpolate_ascending_score(value, breakpoints):
    """Piecewise linear interpolation from ascending input breakpoints to 0..100 score."""
    if value <= breakpoints[0][0]:
        return breakpoints[0][1]
    if value >= breakpoints[-1][0]:
        return breakpoints[-1][1]

    for idx in range(len(breakpoints) - 1):
        x0, y0 = breakpoints[idx]
        x1, y1 = breakpoints[idx + 1]
        if x0 <= value <= x1:
            if x1 == x0:
                return y1
            ratio = (value - x0) / (x1 - x0)
            return y0 + ratio * (y1 - y0)

    return breakpoints[-1][1]


def interpolate_descending_score(value, breakpoints):
    """Piecewise linear interpolation where lower input values map to higher risk scores."""
    if value >= breakpoints[0][0]:
        return breakpoints[0][1]
    if value <= breakpoints[-1][0]:
        return breakpoints[-1][1]

    for idx in range(len(breakpoints) - 1):
        x0, y0 = breakpoints[idx]
        x1, y1 = breakpoints[idx + 1]
        if x1 <= value <= x0:
            if x0 == x1:
                return y1
            ratio = (x0 - value) / (x0 - x1)
            return y0 + ratio * (y1 - y0)

    return breakpoints[-1][1]
