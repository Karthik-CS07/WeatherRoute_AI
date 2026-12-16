"""Rain and total precipitation risk evaluation."""

from risk_engine.configuration import (
    clamp_score,
    classify_risk_score,
    get_risk_config,
    interpolate_ascending_score,
)
from risk_engine.services.load_adjustment import apply_load_adjustment


def evaluate_precipitation_risk(weather, profile_info, config=None):
    """Evaluate rain and precipitation intensity risk (0..100)."""
    cfg = config or get_risk_config()
    rain_cfg = cfg['rain']

    rain_mm = weather.get('rain_mm')
    precip_mm = weather.get('precipitation_mm')
    snowfall_cm = weather.get('snowfall_cm')

    if rain_mm is None and precip_mm is None:
        return {
            'score': None,
            'risk_level': 'UNKNOWN',
            'available': False,
            'weather_values_used': {
                'rain_mm': None,
                'precipitation_mm': None,
            },
            'explanation': 'Rain and precipitation forecast data are unavailable.',
        }

    # Avoid double-counting snow liquid equivalent as rain when snowfall is active.
    if rain_mm is not None and snowfall_cm is not None and float(snowfall_cm) > 0:
        effective_rain = float(rain_mm)
    elif rain_mm is not None and precip_mm is not None:
        effective_rain = max(float(rain_mm), float(precip_mm))
    elif rain_mm is not None:
        effective_rain = float(rain_mm)
    else:
        effective_rain = float(precip_mm)

    base_score = interpolate_ascending_score(effective_rain, rain_cfg['breakpoints'])
    adjusted_score, adjustment_note = apply_load_adjustment('rain', base_score, profile_info)
    risk_level = classify_risk_score(adjusted_score, cfg)

    if effective_rain == 0:
        explanation = 'The available forecast reports zero rainfall and zero precipitation.'
    elif risk_level == 'LOW':
        explanation = f'Light precipitation ({effective_rain} mm/h) presents low wet-weather risk.'
    elif risk_level == 'MODERATE':
        explanation = f'Moderate precipitation ({effective_rain} mm/h) may increase stopping distance.'
    elif risk_level == 'HIGH':
        explanation = f'Heavy precipitation ({effective_rain} mm/h) significantly increases wet-weather driving risk.'
    else:
        explanation = f'Very heavy precipitation ({effective_rain} mm/h) creates severe wet-weather conditions.'

    if adjustment_note and effective_rain > 0:
        explanation = f'{explanation} {adjustment_note}'

    return {
        'score': clamp_score(adjusted_score),
        'risk_level': risk_level,
        'available': True,
        'weather_values_used': {
            'rain_mm': rain_mm,
            'precipitation_mm': precip_mm,
        },
        'explanation': explanation,
    }
