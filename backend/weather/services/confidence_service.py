"""Weather Data Confidence Engine independent of Phase 4 weather-risk scores."""

import math
from datetime import datetime, timezone

from weather.configuration import (
    CONFIDENCE_DISCLAIMER,
    classify_confidence_score,
    get_confidence_config,
)
from weather.exceptions import InvalidCoordinatesError


def _parse_optional_iso_datetime(value):
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        return 'INVALID'
    text = value.strip()
    if text.endswith('Z'):
        text = text[:-1] + '+00:00'
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return 'INVALID'
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _validate_coordinates_safe(latitude, longitude):
    if isinstance(latitude, bool) or isinstance(longitude, bool):
        return False, 'Coordinates must be numeric.'
    if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
        return False, 'Coordinates must be numeric.'
    lat = float(latitude)
    lon = float(longitude)
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return False, 'Coordinates must be finite numbers.'
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        return False, 'Coordinates are outside valid latitude/longitude bounds.'
    return True, None


def _score_by_steps(value, steps, fallback):
    for threshold, score in steps:
        if value <= threshold:
            return score
    return fallback


def _unavailable_confidence_result(checkpoint_id, order, reason, extra_components=None):
    components = {
        'coordinate_validity': {'status': 'VALID', 'valid': True},
        'availability': {'status': 'UNAVAILABLE', 'available': False},
        'completeness': {'status': 'UNAVAILABLE', 'score': None, 'present_count': 0, 'expected_count': 0, 'missing_fields': []},
        'time_alignment': {'status': 'UNAVAILABLE', 'score': None, 'offset_minutes': None},
        'freshness': {'status': 'UNAVAILABLE', 'score': None, 'age_hours': None, 'stale': False},
    }
    if extra_components:
        components.update(extra_components)

    return {
        'checkpoint_id': checkpoint_id,
        'checkpoint_order': order,
        'confidence_score': None,
        'confidence_level': 'UNAVAILABLE',
        'usable': False,
        'components': components,
        'missing_fields': [],
        'reduction_reasons': [reason],
        'explanation': reason,
        'disclaimer': CONFIDENCE_DISCLAIMER,
    }


def assess_checkpoint_confidence(
    checkpoint,
    reference_time=None,
    config=None,
    require_coordinates=True,
):
    """
    Evaluate reliability and completeness of a checkpoint's weather data (1..100 or None).

    Completely independent of Phase 4 hazard/risk severity. Missing weather or invalid
    coordinates produce UNAVAILABLE; missing freshness timestamps are marked UNKNOWN.
    """
    cfg = config or get_confidence_config()
    if not isinstance(checkpoint, dict):
        raise ValueError('Checkpoint entry must be an object.')

    cp_id = checkpoint.get('checkpoint_id') or 'checkpoint_1'
    order = checkpoint.get('checkpoint_order', 1)

    lat = checkpoint.get('latitude')
    lon = checkpoint.get('longitude')
    if require_coordinates or lat is not None or lon is not None:
        coords_ok, coord_reason = _validate_coordinates_safe(lat, lon)
        if not coords_ok:
            return _unavailable_confidence_result(
                cp_id,
                order,
                f'Invalid checkpoint coordinates: {coord_reason}',
                extra_components={
                    'coordinate_validity': {'status': 'INVALID', 'valid': False, 'reason': coord_reason}
                },
            )

    weather = checkpoint.get('weather')
    if not isinstance(weather, dict) or weather.get('available') is False:
        reason = (
            weather.get('unavailable_reason')
            if isinstance(weather, dict) and weather.get('unavailable_reason')
            else 'No usable weather forecast record is available for this checkpoint.'
        )
        return _unavailable_confidence_result(cp_id, order, reason)

    core_fields = cfg['core_fields']
    optional_fields = cfg['optional_fields']
    all_fields = tuple(core_fields) + tuple(optional_fields)

    present_core = [
        f for f in core_fields
        if weather.get(f) is not None and not isinstance(weather.get(f), bool)
    ]
    if not present_core:
        return _unavailable_confidence_result(
            cp_id,
            order,
            'Weather record contains no usable meteorological measurements.',
        )

    present_fields = [
        f for f in all_fields
        if weather.get(f) is not None and not isinstance(weather.get(f), bool)
    ]
    missing_fields = [f for f in all_fields if f not in present_fields]

    # Also honor explicit missing_fields metadata if not already reflected.
    explicit_missing = weather.get('missing_fields')
    if isinstance(explicit_missing, list):
        for field in explicit_missing:
            if field in all_fields and field not in missing_fields and weather.get(field) is None:
                missing_fields.append(field)

    completeness_score = round((len(present_fields) / len(all_fields)) * 100.0, 1)
    reduction_reasons = []
    if missing_fields:
        reduction_reasons.append(
            f'Missing weather fields ({", ".join(missing_fields)}) reduced completeness to '
            f'{len(present_fields)}/{len(all_fields)}.'
        )

    # Time alignment component
    forecast_time_raw = weather.get('forecast_time') or checkpoint.get('forecast_time')
    forecast_dt = _parse_optional_iso_datetime(forecast_time_raw)
    arrival_dt = _parse_optional_iso_datetime(checkpoint.get('estimated_arrival_time'))

    offset_minutes = weather.get('match_offset_minutes')
    if forecast_dt == 'INVALID':
        time_status = 'INVALID_TIMESTAMP'
        time_score = cfg['missing_forecast_time_score']
        offset_minutes = None
        reduction_reasons.append('Forecast timestamp is malformed and could not be verified.')
    elif forecast_dt is None:
        time_status = 'MISSING_TIMESTAMP'
        time_score = cfg['missing_forecast_time_score']
        offset_minutes = None
        reduction_reasons.append(
            'Forecast timestamp is missing; alignment with checkpoint ETA cannot be verified.'
        )
    elif arrival_dt not in (None, 'INVALID'):
        computed_offset = round(abs((forecast_dt - arrival_dt).total_seconds()) / 60.0, 1)
        offset_minutes = computed_offset
        time_score = _score_by_steps(
            computed_offset,
            cfg['time_alignment_steps_minutes'],
            cfg['max_time_offset_fallback_score'],
        )
        time_status = 'ALIGNED' if computed_offset <= 60.0 else 'OFFSET_LARGE'
        if computed_offset > 30.0:
            reduction_reasons.append(
                f'Matched forecast timestamp is {computed_offset} min from checkpoint ETA.'
            )
    elif (
        isinstance(offset_minutes, (int, float))
        and not isinstance(offset_minutes, bool)
        and math.isfinite(offset_minutes)
    ):
        offset_minutes = round(abs(float(offset_minutes)), 1)
        time_score = _score_by_steps(
            offset_minutes,
            cfg['time_alignment_steps_minutes'],
            cfg['max_time_offset_fallback_score'],
        )
        time_status = 'ALIGNED' if offset_minutes <= 60.0 else 'OFFSET_LARGE'
        if offset_minutes > 30.0:
            reduction_reasons.append(
                f'Matched forecast slot differs from target time by {offset_minutes} min.'
            )
    else:
        time_status = 'ETA_UNKNOWN'
        time_score = 70.0
        offset_minutes = None
        reduction_reasons.append(
            'Checkpoint arrival time is unavailable; forecast time alignment cannot be fully verified.'
        )

    # Freshness / forecast age component (never invent fetched_at)
    ref_utc = reference_time or datetime.now(timezone.utc)
    if ref_utc.tzinfo is None:
        ref_utc = ref_utc.replace(tzinfo=timezone.utc)
    else:
        ref_utc = ref_utc.astimezone(timezone.utc)

    fetched_raw = weather.get('fetched_at') or weather.get('forecast_generated_at')
    fetched_dt = _parse_optional_iso_datetime(fetched_raw)
    is_stale_fallback = bool(weather.get('is_stale_fallback'))
    explicit_stale = bool(
        weather.get('is_stale') or weather.get('stale') or is_stale_fallback
    )

    age_hours = None
    is_stale = explicit_stale

    if explicit_stale and fetched_dt in (None, 'INVALID'):
        freshness_status = 'STALE'
        freshness_score = cfg['very_stale_score']
        reduction_reasons.append(
            weather.get('stale_reason') or 'Weather record is flagged as stale fallback cache.'
        )
    elif fetched_dt == 'INVALID':
        freshness_status = 'UNKNOWN'
        freshness_score = None
        reduction_reasons.append(
            'Forecast fetch timestamp is malformed; forecast freshness is UNKNOWN.'
        )
    elif fetched_dt is None:
        freshness_status = 'UNKNOWN'
        freshness_score = None
        reduction_reasons.append(
            'Forecast fetch timestamp is unavailable; forecast freshness is UNKNOWN.'
        )
    else:
        age_hours = round(max(0.0, (ref_utc - fetched_dt).total_seconds() / 3600.0), 2)
        freshness_score = _score_by_steps(
            age_hours,
            cfg['freshness_steps_hours'],
            cfg['very_stale_score'],
        )
        if age_hours > cfg['stale_age_threshold_hours'] or explicit_stale:
            freshness_status = 'STALE'
            is_stale = True
            freshness_score = min(freshness_score, 40.0 if is_stale_fallback else 30.0)
            if is_stale_fallback:
                reduction_reasons.append(
                    weather.get('stale_reason')
                    or f'Using bounded stale cached forecast ({age_hours}h old).'
                )
            else:
                reduction_reasons.append(
                    f'Weather forecast record is stale ({age_hours}h old).'
                )
        else:
            freshness_status = 'FRESH' if age_hours <= 6.0 else 'AGING'
            if age_hours > 6.0:
                reduction_reasons.append(
                    f'Forecast data was fetched {age_hours}h ago.'
                )

    # Weighted confidence combination over known components (never let missing data inflate score)
    weights = cfg['weights']
    active_weights = {
        'completeness': weights['completeness'],
        'time_alignment': weights['time_alignment'],
    }
    component_scores = {
        'completeness': completeness_score,
        'time_alignment': time_score,
    }
    if freshness_score is not None:
        active_weights['freshness'] = weights['freshness']
        component_scores['freshness'] = freshness_score

    weight_sum = sum(active_weights.values())
    raw_score = sum(
        component_scores[k] * (active_weights[k] / weight_sum)
        for k in active_weights
    )

    if freshness_score is None:
        raw_score -= cfg['unknown_age_penalty']
    elif is_stale_fallback:
        raw_score -= cfg.get('stale_fallback_penalty', 12.0)

    is_simulated = bool(
        checkpoint.get('is_simulated_override')
        or str(checkpoint.get('weather_source', '')).endswith('SIMULATED')
        or checkpoint.get('weather_source') == 'SIMULATED_OVERRIDE'
    )
    if is_simulated:
        raw_score -= cfg['simulated_override_penalty']
        reduction_reasons.append(
            'Includes simulated weather overrides rather than real forecast observations.'
        )

    final_score = max(1, min(100, int(round(raw_score))))
    confidence_level = classify_confidence_score(final_score, cfg)

    source_name = (
        'Simulated What-If Override'
        if is_simulated
        else weather.get('data_source') or 'Forecast Record (Unverified Source)'
    )

    if not reduction_reasons:
        explanation = (
            f'High-confidence weather record ({final_score}/100): complete meteorological '
            f'fields aligned with checkpoint schedule.'
        )
    else:
        explanation = f'Confidence {confidence_level} ({final_score}/100): ' + ' '.join(
            reduction_reasons[:2]
        )

    return {
        'checkpoint_id': cp_id,
        'checkpoint_order': order,
        'confidence_score': final_score,
        'confidence_level': confidence_level,
        'usable': True,
        'components': {
            'coordinate_validity': {'status': 'VALID', 'valid': True},
            'availability': {'status': 'AVAILABLE', 'available': True},
            'completeness': {
                'status': 'COMPLETE' if not missing_fields else 'PARTIAL',
                'score': completeness_score,
                'present_count': len(present_fields),
                'expected_count': len(all_fields),
                'missing_fields': missing_fields,
            },
            'time_alignment': {
                'status': time_status,
                'score': time_score,
                'offset_minutes': offset_minutes,
            },
            'freshness': {
                'status': freshness_status,
                'score': freshness_score,
                'age_hours': age_hours,
                'stale': is_stale,
                'is_stale_fallback': is_stale_fallback,
                'fetched_at': fetched_raw if fetched_dt != 'INVALID' else None,
            },
            'source': {
                'name': source_name,
                'is_simulated_override': is_simulated,
                'is_stale_fallback': is_stale_fallback,
            },
        },
        'missing_fields': missing_fields,
        'reduction_reasons': reduction_reasons,
        'explanation': explanation,
        'disclaimer': CONFIDENCE_DISCLAIMER,
    }


def assess_route_weather_confidence(
    route_id,
    checkpoints,
    reference_time=None,
    config=None,
    require_coordinates=True,
):
    """
    Evaluate weather-data reliability across all route checkpoints independently of risk severity.
    """
    if not isinstance(checkpoints, list) or not checkpoints:
        raise InvalidCoordinatesError('checkpoints must be a non-empty list.')

    cfg = config or get_confidence_config()
    assessed = []
    usable_scores = []
    counts = {'HIGH': 0, 'MODERATE': 0, 'LOW': 0, 'UNAVAILABLE': 0}
    reason_freq = {}

    for idx, cp in enumerate(checkpoints, start=1):
        if not isinstance(cp, dict):
            raise InvalidCoordinatesError(f'Checkpoint at index {idx - 1} must be an object.')
        cp_normalized = {
            **cp,
            'checkpoint_id': cp.get('checkpoint_id') or f'checkpoint_{idx}',
            'checkpoint_order': cp.get('checkpoint_order', idx),
        }
        if require_coordinates:
            ok, reason = _validate_coordinates_safe(
                cp_normalized.get('latitude'),
                cp_normalized.get('longitude'),
            )
            if not ok:
                raise InvalidCoordinatesError(
                    f'Checkpoint #{cp_normalized["checkpoint_order"]}: {reason}'
                )

        res = assess_checkpoint_confidence(
            cp_normalized,
            reference_time=reference_time,
            config=cfg,
            require_coordinates=require_coordinates,
        )
        assessed.append(res)
        counts[res['confidence_level']] = counts.get(res['confidence_level'], 0) + 1
        if res['usable'] and res['confidence_score'] is not None:
            usable_scores.append(res['confidence_score'])
        for reason in res['reduction_reasons']:
            reason_freq[reason] = reason_freq.get(reason, 0) + 1

    total = len(assessed)
    usable_count = len(usable_scores)
    usable_pct = round((usable_count / total) * 100.0, 1) if total else 0.0

    if usable_count == 0:
        overall_score = None
        overall_level = 'UNAVAILABLE'
    else:
        # Penalize route-level confidence proportionally when some checkpoints are unavailable.
        mean_usable = sum(usable_scores) / usable_count
        coverage_factor = usable_count / total
        overall_score = max(1, min(100, int(round(mean_usable * coverage_factor))))
        overall_level = classify_confidence_score(overall_score, cfg)

    insufficient_data = (
        usable_count == 0
        or usable_pct < cfg['min_route_sufficiency_percentage']
        or overall_level in ('LOW', 'UNAVAILABLE')
    )

    top_reasons = [
        reason
        for reason, _ in sorted(reason_freq.items(), key=lambda kv: (-kv[1], kv[0]))[:4]
    ]

    if overall_level == 'UNAVAILABLE':
        quality_summary = (
            'Weather-data confidence is UNAVAILABLE because no checkpoints have usable '
            'forecast records. Route safety cannot be reliably determined from weather data.'
        )
    elif insufficient_data:
        quality_summary = (
            f'Insufficient weather-data confidence ({overall_level}, {overall_score}/100): '
            f'only {usable_count}/{total} checkpoints ({usable_pct}%) carry usable weather data.'
        )
    else:
        quality_summary = (
            f'Route weather-data confidence is {overall_level} ({overall_score}/100) across '
            f'{usable_count}/{total} usable checkpoints ({usable_pct}% coverage). '
            'High data confidence reflects forecast reliability, not safe road conditions.'
        )

    return {
        'route_id': route_id,
        'overall_confidence_score': overall_score,
        'overall_confidence_level': overall_level,
        'insufficient_data': insufficient_data,
        'total_checkpoints': total,
        'usable_checkpoint_count': usable_count,
        'usable_coverage_percentage': usable_pct,
        'high_confidence_count': counts['HIGH'],
        'moderate_confidence_count': counts['MODERATE'],
        'low_confidence_count': counts['LOW'],
        'unavailable_checkpoint_count': counts['UNAVAILABLE'],
        'low_or_unavailable_count': counts['LOW'] + counts['UNAVAILABLE'],
        'data_quality_summary': quality_summary,
        'top_reduction_reasons': top_reasons,
        'disclaimer': CONFIDENCE_DISCLAIMER,
        'checkpoints': assessed,
    }
