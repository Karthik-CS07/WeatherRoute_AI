"""Checkpoint and route-level weather risk aggregation engine."""

import math

from risk_engine.configuration import clamp_score, classify_risk_score, get_risk_config
from risk_engine.exceptions import InvalidWeatherInputError
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.precipitation_risk import evaluate_precipitation_risk
from risk_engine.services.risk_explanation import build_checkpoint_explanations
from risk_engine.services.snowfall_risk import evaluate_snowfall_risk
from risk_engine.services.visibility_risk import evaluate_visibility_risk
from risk_engine.services.wind_risk import evaluate_wind_risk

NON_NEGATIVE_WEATHER_FIELDS = (
    'wind_speed_kmh',
    'wind_gusts_kmh',
    'rain_mm',
    'precipitation_mm',
    'snowfall_cm',
    'visibility_m',
)

ROUTE_RISK_DISCLAIMER = (
    'Descriptive weather-based risk assessment only. Average and peak scores do not '
    'certify route safety and do not replace official DOT advisories, road restrictions, '
    'vehicle safety inspections, or professional driver judgment.'
)


def _validate_numeric_field(value, field_name, min_value=None, max_value=None):
    if value is None:
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidWeatherInputError(f'Weather field "{field_name}" must be numeric or null.')
    num = float(value)
    if not math.isfinite(num):
        raise InvalidWeatherInputError(f'Weather field "{field_name}" must be a finite number.')
    if min_value is not None and num < min_value:
        raise InvalidWeatherInputError(
            f'Weather field "{field_name}" cannot be less than {min_value}.'
        )
    if max_value is not None and num > max_value:
        raise InvalidWeatherInputError(
            f'Weather field "{field_name}" cannot exceed {max_value}.'
        )
    return num


def validate_weather_payload(weather):
    """Validate checkpoint weather dictionary and return sanitized copy."""
    if weather is None:
        return {'available': False}

    if not isinstance(weather, dict):
        raise InvalidWeatherInputError('Checkpoint weather field must be an object.')

    if weather.get('available') is False:
        return {'available': False}

    sanitized = dict(weather)
    for field in NON_NEGATIVE_WEATHER_FIELDS:
        sanitized[field] = _validate_numeric_field(weather.get(field), field, min_value=0.0)

    if 'humidity_percent' in weather:
        sanitized['humidity_percent'] = _validate_numeric_field(
            weather.get('humidity_percent'),
            'humidity_percent',
            min_value=0.0,
            max_value=100.0,
        )

    if 'temperature_c' in weather:
        sanitized['temperature_c'] = _validate_numeric_field(
            weather.get('temperature_c'),
            'temperature_c',
            min_value=-90.0,
            max_value=70.0,
        )

    return sanitized


def assess_checkpoint_risk(weather_input, profile_info, config=None):
    """
    Calculate deterministic 0..100 weather risk assessment for a single checkpoint.

    Normalizes weights across available factors and returns UNKNOWN when all factors
    are unavailable.
    """
    cfg = config or get_risk_config()
    weather = validate_weather_payload(weather_input)

    if weather.get('available') is False:
        empty_weather = {}
        factors = {
            'wind': evaluate_wind_risk(empty_weather, profile_info, cfg),
            'rain': evaluate_precipitation_risk(empty_weather, profile_info, cfg),
            'snow': evaluate_snowfall_risk(empty_weather, profile_info, cfg),
            'visibility': evaluate_visibility_risk(empty_weather, profile_info, cfg),
        }
    else:
        factors = {
            'wind': evaluate_wind_risk(weather, profile_info, cfg),
            'rain': evaluate_precipitation_risk(weather, profile_info, cfg),
            'snow': evaluate_snowfall_risk(weather, profile_info, cfg),
            'visibility': evaluate_visibility_risk(weather, profile_info, cfg),
        }

    configured_weights = cfg['weights']
    available_factors = [name for name, f in factors.items() if f['available']]
    excluded_factors = [name for name, f in factors.items() if not f['available']]

    available_weight_sum = sum(configured_weights[name] for name in available_factors)
    effective_weights = {
        name: round(configured_weights[name] / available_weight_sum, 4)
        if (name in available_factors and available_weight_sum > 0)
        else 0.0
        for name in ('wind', 'rain', 'snow', 'visibility')
    }

    if not available_factors or available_weight_sum <= 0:
        overall_score = None
        risk_level = 'UNKNOWN'
        data_status = 'UNAVAILABLE'
    else:
        weighted_total = sum(
            factors[name]['score'] * (configured_weights[name] / available_weight_sum)
            for name in available_factors
        )
        overall_score = clamp_score(weighted_total)
        risk_level = classify_risk_score(overall_score, cfg)
        data_status = 'COMPLETE' if not excluded_factors else 'PARTIAL'

    explanations = build_checkpoint_explanations(
        overall_score=overall_score,
        risk_level=risk_level,
        data_status=data_status,
        factors=factors,
        excluded_factors=excluded_factors,
        profile_info=profile_info,
    )

    return {
        'overall_risk_score': overall_score,
        'risk_level': risk_level,
        'data_status': data_status,
        'available_factor_count': len(available_factors),
        'excluded_factors': excluded_factors,
        'effective_weights': effective_weights,
        'load_profile': profile_info['profile_key'],
        'factors': factors,
        'explanations': explanations,
    }


def assess_route_risk(
    route_id,
    checkpoints,
    load_profile=None,
    vehicle_type=None,
    cargo_type=None,
    load_weight_lbs=None,
    high_profile_cargo=False,
    config=None,
):
    """
    Evaluate risk across all checkpoints of a route and produce a descriptive summary.
    """
    cfg = config or get_risk_config()
    profile_info = resolve_load_profile(
        load_profile=load_profile,
        vehicle_type=vehicle_type,
        cargo_type=cargo_type,
        load_weight_lbs=load_weight_lbs,
        high_profile_cargo=high_profile_cargo,
        config=cfg,
    )

    if not isinstance(checkpoints, list) or not checkpoints:
        raise InvalidWeatherInputError('checkpoints must be a non-empty list.')

    assessed_checkpoints = []
    counts = {'LOW': 0, 'MODERATE': 0, 'HIGH': 0, 'SEVERE': 0, 'UNKNOWN': 0}
    available_scores = []
    highest_checkpoint = None

    for idx, cp in enumerate(checkpoints, start=1):
        if not isinstance(cp, dict):
            raise InvalidWeatherInputError(f'Checkpoint at index {idx - 1} must be an object.')

        assessment = assess_checkpoint_risk(cp.get('weather'), profile_info, cfg)
        level = assessment['risk_level']
        counts[level] = counts.get(level, 0) + 1

        score = assessment['overall_risk_score']
        checkpoint_record = {
            'checkpoint_id': cp.get('checkpoint_id') or f'checkpoint_{idx}',
            'checkpoint_order': cp.get('checkpoint_order', idx),
            'latitude': cp.get('latitude'),
            'longitude': cp.get('longitude'),
            'distance_from_origin_miles': cp.get('distance_from_origin_miles'),
            'estimated_arrival_time': cp.get('estimated_arrival_time'),
            'risk_assessment': assessment,
        }
        assessed_checkpoints.append(checkpoint_record)

        if score is not None:
            available_scores.append(score)
            if highest_checkpoint is None or score > highest_checkpoint['overall_risk_score']:
                highest_checkpoint = {
                    'checkpoint_id': checkpoint_record['checkpoint_id'],
                    'checkpoint_order': checkpoint_record['checkpoint_order'],
                    'latitude': checkpoint_record['latitude'],
                    'longitude': checkpoint_record['longitude'],
                    'distance_from_origin_miles': checkpoint_record['distance_from_origin_miles'],
                    'estimated_arrival_time': checkpoint_record['estimated_arrival_time'],
                    'overall_risk_score': score,
                    'risk_level': level,
                    'data_status': assessment['data_status'],
                }

    total_count = len(assessed_checkpoints)
    available_count = len(available_scores)
    available_pct = round((available_count / total_count) * 100.0, 1) if total_count else 0.0
    average_score = (
        round(sum(available_scores) / available_count, 1) if available_count else None
    )
    highest_score = max(available_scores) if available_scores else None

    from risk_engine.services.hotspot_service import identify_route_hotspots
    from weather.services.confidence_service import assess_route_weather_confidence

    hotspot_inputs = [
        {**cp_rec, 'weather': src_cp.get('weather')}
        for cp_rec, src_cp in zip(assessed_checkpoints, checkpoints)
    ]
    hotspot_data = identify_route_hotspots(
        route_id=route_id,
        checkpoints=hotspot_inputs,
        hotspot_config=None,
        risk_config=cfg,
        require_coordinates=False,
    )

    confidence_inputs = [
        {
            **cp_rec,
            'weather': src_cp.get('weather'),
            'weather_source': src_cp.get('weather_source'),
            'is_simulated_override': src_cp.get('is_simulated_override'),
        }
        for cp_rec, src_cp in zip(assessed_checkpoints, checkpoints)
    ]
    weather_confidence = assess_route_weather_confidence(
        route_id=route_id,
        checkpoints=confidence_inputs,
        require_coordinates=False,
    )
    conf_by_id = {c['checkpoint_id']: c for c in weather_confidence['checkpoints']}
    assessed_with_conf = [
        {**cp_rec, 'data_confidence': conf_by_id.get(cp_rec['checkpoint_id'])}
        for cp_rec in assessed_checkpoints
    ]

    return {
        'route_id': route_id,
        'load_profile': {
            'profile_key': profile_info['profile_key'],
            'label': profile_info['label'],
            'description': profile_info['description'],
            'is_default': profile_info['is_default'],
            'high_profile_cargo': profile_info['high_profile_cargo'],
            'vehicle_type': profile_info['vehicle_type'],
            'cargo_type': profile_info['cargo_type'],
            'load_weight_lbs': profile_info['load_weight_lbs'],
        },
        'configuration': {
            'weights': cfg['weights'],
            'thresholds': cfg['thresholds'],
        },
        'route_summary': {
            'total_checkpoints': total_count,
            'low_risk_count': counts['LOW'],
            'moderate_risk_count': counts['MODERATE'],
            'high_risk_count': counts['HIGH'],
            'severe_risk_count': counts['SEVERE'],
            'unknown_risk_count': counts['UNKNOWN'],
            'available_assessment_count': available_count,
            'available_assessment_percentage': available_pct,
            'average_risk_score': average_score,
            'highest_risk_score': highest_score,
            'highest_risk_checkpoint': highest_checkpoint,
            'hotspot_count': hotspot_data['hotspot_summary']['total_hotspots'],
            'severe_hotspot_count': hotspot_data['hotspot_summary']['severe_hotspot_count'],
            'high_hotspot_count': hotspot_data['hotspot_summary']['high_hotspot_count'],
            'weather_confidence_score': weather_confidence['overall_confidence_score'],
            'weather_confidence_level': weather_confidence['overall_confidence_level'],
            'disclaimer': ROUTE_RISK_DISCLAIMER,
        },
        'hotspots': hotspot_data['hotspots'],
        'hotspot_summary': hotspot_data['hotspot_summary'],
        'weather_confidence': weather_confidence,
        'checkpoints': assessed_with_conf,
    }
