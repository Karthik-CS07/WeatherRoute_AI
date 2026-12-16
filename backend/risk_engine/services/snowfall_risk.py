"""Snowfall risk evaluation (never infers road ice or accumulation from temperature)."""

from risk_engine.configuration import (
    clamp_score,
    classify_risk_score,
    get_risk_config,
    interpolate_ascending_score,
)
from risk_engine.services.load_adjustment import apply_load_adjustment


def evaluate_snowfall_risk(weather, profile_info, config=None):
    """Evaluate forecast snowfall rate risk (0..100); missing snowfall stays UNKNOWN."""
    cfg = config or get_risk_config()
    snow_cfg = cfg['snow']

    snowfall_cm = weather.get('snowfall_cm')
    if snowfall_cm is None:
        return {
            'score': None,
            'risk_level': 'UNKNOWN',
            'available': False,
            'weather_values_used': {
                'snowfall_cm': None,
            },
            'explanation': 'Snowfall forecast data is unavailable.',
        }

    snow_val = float(snowfall_cm)
    base_score = interpolate_ascending_score(snow_val, snow_cfg['breakpoints'])
    adjusted_score, adjustment_note = apply_load_adjustment('snow', base_score, profile_info)
    risk_level = classify_risk_score(adjusted_score, cfg)

    if snow_val == 0:
        explanation = 'The available forecast reports zero snowfall.'
    elif risk_level == 'LOW':
        explanation = f'Light snowfall ({snow_val} cm/h) presents low winter-weather risk.'
    elif risk_level == 'MODERATE':
        explanation = f'Moderate snowfall ({snow_val} cm/h) increases winter driving risk.'
    elif risk_level == 'HIGH':
        explanation = f'Heavy snowfall ({snow_val} cm/h) substantially increases winter-weather risk.'
    else:
        explanation = f'Intense snowfall ({snow_val} cm/h) represents severe winter-weather conditions.'

    if adjustment_note and snow_val > 0:
        explanation = f'{explanation} {adjustment_note}'

    return {
        'score': clamp_score(adjusted_score),
        'risk_level': risk_level,
        'available': True,
        'weather_values_used': {
            'snowfall_cm': snowfall_cm,
        },
        'explanation': explanation,
    }
