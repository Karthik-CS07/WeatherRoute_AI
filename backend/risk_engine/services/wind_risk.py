"""Wind speed and wind gust risk evaluation with load-profile adjustments."""

from risk_engine.configuration import (
    clamp_score,
    classify_risk_score,
    get_risk_config,
    interpolate_ascending_score,
)
from risk_engine.services.load_adjustment import apply_load_adjustment


def evaluate_wind_risk(weather, profile_info, config=None):
    """Evaluate sustained wind and wind gust risk (0..100) for the given vehicle profile."""
    cfg = config or get_risk_config()
    wind_cfg = cfg['wind']

    wind_speed = weather.get('wind_speed_kmh')
    wind_gusts = weather.get('wind_gusts_kmh')

    if wind_speed is None and wind_gusts is None:
        return {
            'score': None,
            'risk_level': 'UNKNOWN',
            'available': False,
            'weather_values_used': {
                'wind_speed_kmh': None,
                'wind_gusts_kmh': None,
            },
            'explanation': 'Sustained wind speed and wind gust data are unavailable.',
        }

    sustained_score = (
        interpolate_ascending_score(float(wind_speed), wind_cfg['sustained_breakpoints'])
        if wind_speed is not None
        else None
    )
    gust_score = (
        interpolate_ascending_score(float(wind_gusts), wind_cfg['gust_breakpoints'])
        if wind_gusts is not None
        else None
    )

    gust_mult = profile_info['multipliers'].get('gust', 1.0)
    if sustained_score is not None and gust_score is not None:
        effective_gust = min(100.0, gust_score * gust_mult)
        base_score = (
            wind_cfg['sustained_blend'] * sustained_score
            + wind_cfg['gust_blend'] * effective_gust
        )
    elif sustained_score is not None:
        base_score = sustained_score
    else:
        base_score = min(100.0, gust_score * gust_mult)

    adjusted_score, adjustment_note = apply_load_adjustment('wind', base_score, profile_info)
    risk_level = classify_risk_score(adjusted_score, cfg)

    parts = []
    if wind_speed is not None:
        parts.append(f'sustained wind {wind_speed} km/h')
    if wind_gusts is not None:
        parts.append(f'wind gusts {wind_gusts} km/h')
    metrics_summary = ' and '.join(parts)

    if risk_level == 'LOW':
        explanation = f'Forecast reports low wind exposure ({metrics_summary}).'
    elif risk_level == 'MODERATE':
        explanation = f'Moderate wind conditions ({metrics_summary}) warrant lateral stability awareness.'
    elif risk_level == 'HIGH':
        explanation = f'Elevated wind intensity ({metrics_summary}) creates high crosswind exposure.'
    else:
        explanation = f'Severe wind conditions ({metrics_summary}) indicate substantial crosswind exposure.'

    if adjustment_note:
        explanation = f'{explanation} {adjustment_note}'

    return {
        'score': clamp_score(adjusted_score),
        'risk_level': risk_level,
        'available': True,
        'weather_values_used': {
            'wind_speed_kmh': wind_speed,
            'wind_gusts_kmh': wind_gusts,
        },
        'explanation': explanation,
    }
