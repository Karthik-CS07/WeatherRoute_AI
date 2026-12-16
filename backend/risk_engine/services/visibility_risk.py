"""Visibility risk evaluation (treats missing visibility strictly as UNKNOWN)."""

from risk_engine.configuration import (
    clamp_score,
    classify_risk_score,
    get_risk_config,
    interpolate_descending_score,
)
from risk_engine.services.load_adjustment import apply_load_adjustment


def evaluate_visibility_risk(weather, profile_info, config=None):
    """Evaluate forecast horizontal visibility risk (0..100)."""
    cfg = config or get_risk_config()
    vis_cfg = cfg['visibility']

    visibility_m = weather.get('visibility_m')
    if visibility_m is None:
        return {
            'score': None,
            'risk_level': 'UNKNOWN',
            'available': False,
            'weather_values_used': {
                'visibility_m': None,
            },
            'explanation': 'Visibility data is unavailable.',
        }

    vis_val = float(visibility_m)
    base_score = interpolate_descending_score(vis_val, vis_cfg['breakpoints'])
    adjusted_score, _ = apply_load_adjustment('visibility', base_score, profile_info)
    risk_level = classify_risk_score(adjusted_score, cfg)

    vis_km = round(vis_val / 1000.0, 2)
    if risk_level == 'LOW':
        explanation = f'Forecast horizontal visibility ({vis_km} km) is clear.'
    elif risk_level == 'MODERATE':
        explanation = f'Reduced visibility ({vis_km} km) increases visual reaction demand.'
    elif risk_level == 'HIGH':
        explanation = f'Low visibility ({vis_km} km) creates high visual-impairment risk.'
    else:
        explanation = f'Critically low visibility ({vis_km} km) poses severe visual-impairment risk.'

    return {
        'score': clamp_score(adjusted_score),
        'risk_level': risk_level,
        'available': True,
        'weather_values_used': {
            'visibility_m': visibility_m,
        },
        'explanation': explanation,
    }
