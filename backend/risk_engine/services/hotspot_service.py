"""Deterministic Risk Hotspot Intelligence service built atop Phase 4 risk outputs."""

import math

from risk_engine.configuration import get_hotspot_config, get_risk_config
from risk_engine.exceptions import InvalidWeatherInputError
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk

HOTSPOT_DISCLAIMER = (
    'Risk hotspots are derived from sampled weather checkpoints along the route, not live '
    'road sensors. Heuristic risk scores do not certify road safety or replace official DOT '
    'advisories and professional driver judgment.'
)

FACTOR_LABELS = {
    'wind': 'Wind & Gusts',
    'rain': 'Rain & Precipitation',
    'snow': 'Snowfall',
    'visibility': 'Reduced Visibility',
}


def _validate_coord_pair(latitude, longitude, cp_label, require_coordinates=True):
    if latitude is None and longitude is None and not require_coordinates:
        return None, None
    if isinstance(latitude, bool) or isinstance(longitude, bool):
        raise InvalidWeatherInputError(f'{cp_label} has invalid boolean coordinates.')
    if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
        raise InvalidWeatherInputError(f'{cp_label} must provide numeric latitude and longitude.')
    lat = float(latitude)
    lon = float(longitude)
    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise InvalidWeatherInputError(f'{cp_label} coordinates must be finite numbers.')
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise InvalidWeatherInputError(
            f'{cp_label} coordinates are outside valid bounds (-90..90, -180..180).'
        )
    return round(lat, 6), round(lon, 6)


def _validate_distance(value, fallback_idx):
    if value is None:
        return float(fallback_idx - 1)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise InvalidWeatherInputError(
            f'Checkpoint #{fallback_idx} has an invalid distance_from_origin_miles value.'
        )
    dist = float(value)
    if dist < 0:
        raise InvalidWeatherInputError(
            f'Checkpoint #{fallback_idx} distance_from_origin_miles cannot be negative.'
        )
    return round(dist, 2)


def _extract_contributing_factors(cluster):
    factor_peaks = {}
    metrics = {
        'max_wind_speed_kmh': None,
        'max_wind_gusts_kmh': None,
        'max_precipitation_mm': None,
        'max_rain_mm': None,
        'max_snowfall_cm': None,
        'min_visibility_m': None,
    }

    for cp in cluster:
        assessment = cp.get('risk_assessment') or {}
        factors = assessment.get('factors') or {}
        for factor_key, f_data in factors.items():
            if not isinstance(f_data, dict) or not f_data.get('available'):
                continue
            score = f_data.get('score')
            if score is None:
                continue
            existing = factor_peaks.get(factor_key)
            if existing is None or score > existing['peak_score']:
                factor_peaks[factor_key] = {
                    'factor': factor_key,
                    'label': FACTOR_LABELS.get(factor_key, factor_key.title()),
                    'peak_score': score,
                    'risk_level': f_data.get('risk_level'),
                    'explanation': f_data.get('explanation'),
                }

        weather = cp.get('weather')
        if isinstance(weather, dict) and weather.get('available') is not False:
            for w_key, target_key, fn in (
                ('wind_speed_kmh', 'max_wind_speed_kmh', max),
                ('wind_gusts_kmh', 'max_wind_gusts_kmh', max),
                ('precipitation_mm', 'max_precipitation_mm', max),
                ('rain_mm', 'max_rain_mm', max),
                ('snowfall_cm', 'max_snowfall_cm', max),
                ('visibility_m', 'min_visibility_m', min),
            ):
                val = weather.get(w_key)
                if isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val):
                    metrics[target_key] = (
                        round(float(val), 2)
                        if metrics[target_key] is None
                        else round(fn(metrics[target_key], float(val)), 2)
                    )

    elevated = sorted(
        factor_peaks.values(),
        key=lambda item: (-item['peak_score'], item['factor']),
    )
    non_null_metrics = {k: v for k, v in metrics.items() if v is not None}
    return elevated, non_null_metrics


def _build_hotspot_record(cluster, order_idx):
    peak_cp = max(
        cluster,
        key=lambda c: (
            c['risk_assessment']['overall_risk_score'],
            -c['distance_from_origin_miles'],
        ),
    )
    severities = [c['risk_assessment']['risk_level'] for c in cluster]
    severity = 'SEVERE' if 'SEVERE' in severities else 'HIGH'
    scores = [c['risk_assessment']['overall_risk_score'] for c in cluster]
    peak_score = max(scores)
    avg_score = round(sum(scores) / len(scores), 1)

    start_cp = cluster[0]
    end_cp = cluster[-1]
    start_dist = start_cp['distance_from_origin_miles']
    end_dist = end_cp['distance_from_origin_miles']
    affected_supported = len(cluster) >= 2 and end_dist >= start_dist
    affected_miles = round(end_dist - start_dist, 2) if affected_supported else None

    contributing_factors, weather_metrics = _extract_contributing_factors(cluster)
    elevated_names = [
        f'{f["label"]} ({f["peak_score"]}/100)'
        for f in contributing_factors
        if f['peak_score'] >= 25
    ] or [f'{f["label"]} ({f["peak_score"]}/100)' for f in contributing_factors[:2]]

    cp_ids = [c['checkpoint_id'] for c in cluster]
    if len(cluster) == 1:
        location_desc = f'checkpoint #{start_cp["checkpoint_order"]} ({start_dist} mi from origin)'
    else:
        location_desc = (
            f'{len(cluster)} nearby checkpoints from {start_dist} mi to {end_dist} mi '
            f'({affected_miles} mi span)'
        )

    factor_clause = (
        f' Primary drivers: {", ".join(elevated_names)}.'
        if elevated_names
        else ''
    )
    explanation = (
        f'{severity} weather-risk hotspot at {location_desc} with peak score '
        f'{peak_score}/100.{factor_clause}'
    )

    return {
        'hotspot_id': f'hotspot_{order_idx}',
        'hotspot_order': order_idx,
        'severity': severity,
        'peak_risk_score': peak_score,
        'average_risk_score': avg_score,
        'checkpoint_count': len(cluster),
        'checkpoint_ids': cp_ids,
        'start_checkpoint_id': start_cp['checkpoint_id'],
        'end_checkpoint_id': end_cp['checkpoint_id'],
        'start_distance_miles': start_dist,
        'end_distance_miles': end_dist,
        'affected_distance_miles': affected_miles,
        'affected_distance_supported': affected_supported,
        'peak_checkpoint_id': peak_cp['checkpoint_id'],
        'peak_latitude': peak_cp['latitude'],
        'peak_longitude': peak_cp['longitude'],
        'peak_distance_miles': peak_cp['distance_from_origin_miles'],
        'estimated_arrival_start': start_cp.get('estimated_arrival_time'),
        'estimated_arrival_end': end_cp.get('estimated_arrival_time'),
        'coordinates': [
            {
                'checkpoint_id': c['checkpoint_id'],
                'checkpoint_order': c['checkpoint_order'],
                'latitude': c['latitude'],
                'longitude': c['longitude'],
                'distance_from_origin_miles': c['distance_from_origin_miles'],
                'risk_level': c['risk_assessment']['risk_level'],
                'overall_risk_score': c['risk_assessment']['overall_risk_score'],
            }
            for c in cluster
        ],
        'contributing_factors': contributing_factors,
        'weather_metrics': weather_metrics,
        'explanation': explanation,
    }


def identify_route_hotspots(
    route_id=None,
    checkpoints=None,
    load_profile=None,
    hotspot_config=None,
    risk_config=None,
    require_coordinates=True,
):
    """
    Identify concentrated HIGH and SEVERE weather-risk hotspots in route order.

    Reuses Phase 4 risk_assessment results when present (or computes them from weather
    payloads using Phase 4 risk_engine when omitted), preserves isolated single SEVERE/HIGH
    checkpoints, avoids duplicate records, and never marks missing data as LOW risk.
    """
    if not isinstance(checkpoints, list) or not checkpoints:
        raise InvalidWeatherInputError('checkpoints must be a non-empty list.')

    hs_cfg = hotspot_config or get_hotspot_config()
    r_cfg = risk_config or get_risk_config()
    qualifying = set(hs_cfg.get('qualifying_risk_levels', ('HIGH', 'SEVERE')))
    max_gap_miles = float(hs_cfg.get('max_grouping_gap_miles', 55.0))
    require_contiguous = bool(hs_cfg.get('require_contiguous_elevated', True))

    profile_info = None
    normalized = []
    seen_ids = set()
    seen_spatial = set()
    deduplicated_count = 0

    for idx, raw_cp in enumerate(checkpoints, start=1):
        if not isinstance(raw_cp, dict):
            raise InvalidWeatherInputError(f'Checkpoint at index {idx - 1} must be an object.')

        order = raw_cp.get('checkpoint_order', idx)
        if isinstance(order, bool) or not isinstance(order, int) or order < 1:
            raise InvalidWeatherInputError(f'Checkpoint at index {idx - 1} has invalid checkpoint_order.')

        cp_id = str(raw_cp.get('checkpoint_id') or f'checkpoint_{order}')
        lat, lon = _validate_coord_pair(
            raw_cp.get('latitude'),
            raw_cp.get('longitude'),
            f'Checkpoint "{cp_id}"',
            require_coordinates=require_coordinates,
        )
        dist = _validate_distance(raw_cp.get('distance_from_origin_miles'), idx)

        spatial_key = (round(lat, 5), round(lon, 5), dist) if lat is not None and lon is not None else None
        if cp_id in seen_ids or (spatial_key is not None and spatial_key in seen_spatial):
            deduplicated_count += 1
            continue
        seen_ids.add(cp_id)
        if spatial_key is not None:
            seen_spatial.add(spatial_key)

        assessment = raw_cp.get('risk_assessment')
        if not isinstance(assessment, dict):
            if profile_info is None:
                profile_info = resolve_load_profile(load_profile=load_profile, config=r_cfg)
            assessment = assess_checkpoint_risk(raw_cp.get('weather'), profile_info, r_cfg)

        normalized.append(
            {
                'checkpoint_id': cp_id,
                'checkpoint_order': order,
                'latitude': lat,
                'longitude': lon,
                'distance_from_origin_miles': dist,
                'estimated_arrival_time': raw_cp.get('estimated_arrival_time'),
                'weather': raw_cp.get('weather'),
                'risk_assessment': assessment,
            }
        )

    ordered = sorted(normalized, key=lambda c: (c['distance_from_origin_miles'], c['checkpoint_order']))

    unknown_ids = [
        c['checkpoint_id']
        for c in ordered
        if c['risk_assessment'].get('risk_level') == 'UNKNOWN'
    ]

    clusters = []
    current_cluster = []

    for cp in ordered:
        level = cp['risk_assessment'].get('risk_level')
        score = cp['risk_assessment'].get('overall_risk_score')
        if level in qualifying and score is not None:
            if not current_cluster:
                current_cluster = [cp]
            else:
                gap = cp['distance_from_origin_miles'] - current_cluster[-1]['distance_from_origin_miles']
                if gap <= max_gap_miles:
                    current_cluster.append(cp)
                else:
                    clusters.append(current_cluster)
                    current_cluster = [cp]
        else:
            if current_cluster and require_contiguous:
                clusters.append(current_cluster)
                current_cluster = []

    if current_cluster:
        clusters.append(current_cluster)

    hotspots = [_build_hotspot_record(cluster, idx) for idx, cluster in enumerate(clusters, start=1)]
    high_count = sum(1 for h in hotspots if h['severity'] == 'HIGH')
    severe_count = sum(1 for h in hotspots if h['severity'] == 'SEVERE')
    affected_cp_count = sum(h['checkpoint_count'] for h in hotspots)
    highest_severity = 'SEVERE' if severe_count > 0 else ('HIGH' if high_count > 0 else 'NONE')

    if hotspots:
        summary_text = (
            f'Detected {len(hotspots)} risk hotspot(s) across {affected_cp_count} elevated '
            f'checkpoint(s) ({severe_count} SEVERE, {high_count} HIGH).'
        )
    elif len(unknown_ids) == len(ordered):
        summary_text = (
            'No risk hotspots could be verified because weather data is unavailable across '
            'all route checkpoints.'
        )
    else:
        summary_text = 'No HIGH or SEVERE risk hotspots detected across assessed checkpoints.'

    if unknown_ids and hotspots:
        summary_text += (
            f' Note: {len(unknown_ids)} checkpoint(s) have UNKNOWN weather risk and cannot be '
            'assumed safe.'
        )

    return {
        'route_id': route_id,
        'hotspots': hotspots,
        'hotspot_summary': {
            'route_id': route_id,
            'total_hotspots': len(hotspots),
            'high_hotspot_count': high_count,
            'severe_hotspot_count': severe_count,
            'highest_severity': highest_severity,
            'affected_checkpoint_count': affected_cp_count,
            'unknown_checkpoint_count': len(unknown_ids),
            'unknown_checkpoint_ids': unknown_ids,
            'deduplicated_checkpoint_count': deduplicated_count,
            'has_hotspots': len(hotspots) > 0,
            'grouping_threshold_miles': max_gap_miles,
            'summary_text': summary_text,
            'disclaimer': HOTSPOT_DISCLAIMER,
        },
    }
