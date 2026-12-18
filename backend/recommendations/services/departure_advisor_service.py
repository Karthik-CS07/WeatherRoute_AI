"""Smart Departure Time Advisor service reusing Phase 3-5 engines."""

import math
from datetime import timedelta, timezone

from recommendations.configuration import get_recommendation_config
from recommendations.exceptions import InvalidRouteEvaluationInputError
from recommendations.services.recommendation_engine import (
    RECOMMENDATION_DISCLAIMER,
    _determine_route_status,
    _ranking_key,
    _validate_thresholds,
)
from recommendations.services.risk_exposure_calculator import calculate_route_risk_exposure
from risk_engine.configuration import classify_risk_score
from risk_engine.services.hotspot_service import identify_route_hotspots
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk
from weather.exceptions import WeatherError
from weather.services.confidence_service import assess_route_weather_confidence
from weather.services.open_meteo_service import (
    fetch_hourly_forecast,
    fetch_hourly_forecasts_batch_with_errors,
    quantize_coordinate,
    validate_lat_lon,
)
from weather.services.weather_checkpoint_service import (
    calculate_checkpoint_arrival_time,
    generate_route_checkpoints,
)
from weather.services.weather_matching_service import match_forecast_to_arrival


def _extract_duration_seconds(route_data, route_id):
    dur_s = route_data.get('duration_seconds')
    dur_m = route_data.get('duration_minutes')

    if dur_s is not None:
        if (
            isinstance(dur_s, bool)
            or not isinstance(dur_s, (int, float))
            or not math.isfinite(dur_s)
            or float(dur_s) <= 0
        ):
            raise InvalidRouteEvaluationInputError(
                f'Route "{route_id}" has an invalid duration_seconds value.'
            )
        return float(dur_s)

    if dur_m is not None:
        if (
            isinstance(dur_m, bool)
            or not isinstance(dur_m, (int, float))
            or not math.isfinite(dur_m)
            or float(dur_m) <= 0
        ):
            raise InvalidRouteEvaluationInputError(
                f'Route "{route_id}" has an invalid duration_minutes value.'
            )
        return float(dur_m) * 60.0

    raise InvalidRouteEvaluationInputError(
        f'Route "{route_id}" must provide positive duration_seconds or duration_minutes.'
    )


def _format_offset_label(offset_hours):
    if offset_hours == 0:
        return 'Current Departure (0h)'
    unit = 'Hour' if offset_hours == 1 else 'Hours'
    return f'+{offset_hours} {unit} Later'


def _unavailable_weather(reason):
    return {
        'available': False,
        'partial_data': False,
        'forecast_time': None,
        'match_offset_minutes': None,
        'within_48h_horizon': False,
        'unavailable_reason': reason,
        'missing_fields': [],
    }


def _resolve_route_checkpoints(route_data, scenario_departure_dt, duration_seconds):
    route_id = route_data['route_id']
    distance_miles = float(route_data['distance_miles'])
    provided = route_data.get('checkpoints')

    if provided is None:
        generated = generate_route_checkpoints(
            route_id=route_id,
            geometry=route_data.get('geometry'),
            distance_miles=distance_miles,
            duration_seconds=duration_seconds,
            departure_datetime=scenario_departure_dt,
        )
        return generated['checkpoints']

    if not isinstance(provided, list) or not provided:
        raise InvalidRouteEvaluationInputError(
            f'Checkpoints for route "{route_id}" must be a non-empty list.'
        )

    resolved = []
    prev_dist = None
    for idx, cp in enumerate(provided, start=1):
        if not isinstance(cp, dict):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint at index {idx - 1} for route "{route_id}" must be an object.'
            )

        lat, lon = validate_lat_lon(cp.get('latitude'), cp.get('longitude'))
        dist = cp.get('distance_from_origin_miles')
        if isinstance(dist, bool) or not isinstance(dist, (int, float)) or not math.isfinite(dist):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{idx} for route "{route_id}" is missing valid distance_from_origin_miles.'
            )
        dist_val = float(dist)
        if dist_val < 0 or dist_val > (distance_miles * 1.05 + 0.5):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{idx} distance ({dist_val} mi) exceeds route "{route_id}" distance.',
                error_code='inconsistent_checkpoint_ordering',
            )
        if prev_dist is not None and dist_val < prev_dist:
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint distances for route "{route_id}" must be non-decreasing.',
                error_code='inconsistent_checkpoint_ordering',
            )
        prev_dist = dist_val

        order = cp.get('checkpoint_order', idx)
        arrival_dt = calculate_checkpoint_arrival_time(
            departure_datetime=scenario_departure_dt,
            total_duration_seconds=duration_seconds,
            distance_from_origin_miles=dist_val,
            total_distance_miles=distance_miles,
        )

        resolved.append(
            {
                'checkpoint_id': cp.get('checkpoint_id') or f'checkpoint_{order}',
                'route_id': route_id,
                'checkpoint_order': order,
                'latitude': lat,
                'longitude': lon,
                'distance_from_origin_miles': round(dist_val, 2),
                'estimated_arrival_time': arrival_dt.isoformat(),
                '_arrival_dt': arrival_dt,
            }
        )

    return resolved


def _evaluate_route_for_scenario(
    route_data,
    scenario_departure_dt,
    profile_info,
    rec_config,
    prefetched_batch=None,
):
    route_id = route_data['route_id']
    route_name = route_data['route_name']
    distance_miles = float(route_data['distance_miles'])
    duration_seconds = _extract_duration_seconds(route_data, route_id)
    duration_minutes = round(duration_seconds / 60.0, 2)

    scenario_arrival_dt = calculate_checkpoint_arrival_time(
        departure_datetime=scenario_departure_dt,
        total_duration_seconds=duration_seconds,
        distance_from_origin_miles=distance_miles,
        total_distance_miles=distance_miles,
    )

    checkpoints = _resolve_route_checkpoints(
        route_data,
        scenario_departure_dt,
        duration_seconds,
    )

    assessed_checkpoints = []
    counts = {'LOW': 0, 'MODERATE': 0, 'HIGH': 0, 'SEVERE': 0, 'UNKNOWN': 0}
    upstream_errors = []

    for cp in checkpoints:
        arrival_dt = cp.pop('_arrival_dt')
        try:
            if prefetched_batch is not None:
                qkey = quantize_coordinate(cp['latitude'], cp['longitude'])
                forecast_payload = prefetched_batch['forecasts'].get(qkey)
                if forecast_payload is None:
                    raise prefetched_batch['errors'].get(qkey) or WeatherError()
            else:
                forecast_payload = fetch_hourly_forecast(cp['latitude'], cp['longitude'])
            weather = match_forecast_to_arrival(forecast_payload, arrival_dt)
        except WeatherError as exc:
            upstream_errors.append(exc)
            weather = _unavailable_weather(exc.message)

        risk_assessment = assess_checkpoint_risk(weather, profile_info)
        level = risk_assessment['risk_level']
        counts[level] = counts.get(level, 0) + 1

        assessed_checkpoints.append(
            {
                'checkpoint_id': cp['checkpoint_id'],
                'checkpoint_order': cp['checkpoint_order'],
                'latitude': cp['latitude'],
                'longitude': cp['longitude'],
                'distance_from_origin_miles': cp['distance_from_origin_miles'],
                'estimated_arrival_time': cp['estimated_arrival_time'],
                'weather': weather,
                'risk_assessment': risk_assessment,
            }
        )

    if upstream_errors and len(upstream_errors) == len(checkpoints):
        raise upstream_errors[0]

    exposure = calculate_route_risk_exposure(
        checkpoints=assessed_checkpoints,
        total_distance_miles=distance_miles,
        config=rec_config,
    )

    assessed_count = sum(
        1 for cp in assessed_checkpoints if cp['risk_assessment']['risk_level'] != 'UNKNOWN'
    )
    unavailable_count = len(assessed_checkpoints) - assessed_count
    avg_score = exposure['average_risk_score']
    max_score = exposure['max_risk_score']
    rounded_avg = int(round(avg_score)) if avg_score is not None else None
    overall_level = classify_risk_score(rounded_avg) if rounded_avg is not None else 'UNKNOWN'

    thresholds = rec_config['thresholds']
    if assessed_count == 0 or exposure['weather_coverage_percentage'] < thresholds['min_conditional_weather_coverage_pct']:
        route_assessment_status = 'UNAVAILABLE'
    elif unavailable_count > 0:
        route_assessment_status = 'PARTIAL'
    else:
        route_assessment_status = 'ASSESSED'

    hotspot_data = identify_route_hotspots(
        route_id=route_id,
        checkpoints=assessed_checkpoints,
        require_coordinates=True,
    )
    confidence_report = assess_route_weather_confidence(
        route_id=route_id,
        checkpoints=assessed_checkpoints,
        require_coordinates=True,
    )
    conf_by_id = {c['checkpoint_id']: c for c in confidence_report['checkpoints']}
    enriched_checkpoints = [
        {**cp, 'data_confidence': conf_by_id.get(cp['checkpoint_id'])}
        for cp in assessed_checkpoints
    ]

    route_metrics = {
        'route_id': route_id,
        'route_name': route_name,
        'distance_miles': round(distance_miles, 2),
        'duration_minutes': duration_minutes,
        'departure_datetime': scenario_departure_dt.isoformat(),
        'estimated_arrival_datetime': scenario_arrival_dt.isoformat(),
        'assessed_checkpoint_count': assessed_count,
        'unavailable_checkpoint_count': unavailable_count,
        'risk_score': avg_score,
        'max_risk_score': max_score,
        'risk_level': overall_level,
        'checkpoint_counts': counts,
        'exposure': exposure,
        'severe_exposure_miles': exposure['severe_exposure_miles'],
        'high_exposure_miles': exposure['high_exposure_miles'],
        'moderate_exposure_miles': exposure['moderate_exposure_miles'],
        'low_exposure_miles': exposure['low_exposure_miles'],
        'unknown_exposure_miles': exposure['unknown_exposure_miles'],
        'weather_coverage_percentage': exposure['weather_coverage_percentage'],
        'average_risk_score': avg_score,
        'assessment_status': route_assessment_status,
        'hotspots': hotspot_data['hotspots'],
        'hotspot_summary': hotspot_data['hotspot_summary'],
        'weather_confidence': confidence_report,
        'checkpoint_assessments': enriched_checkpoints,
    }
    route_metrics['recommendation_status'] = _determine_route_status(route_metrics, thresholds)
    return route_metrics


def _build_scenario_narrative(preferred_scenario, baseline_scenario, all_scenarios, status):
    if status == 'NO_RECOMMENDATION':
        return {
            'explanation': (
                'No departure scenario meets minimum forecast weather coverage criteria; '
                'departure recommendation cannot be issued reliably.'
            ),
            'benefits': [],
            'trade_offs': [
                'All evaluated departure scenarios lack sufficient forecast coverage within the available Open-Meteo horizon.'
            ],
            'unavailable_notes': [
                f'{s["display_label"]}: {s["best_route_weather_coverage_percentage"]}% weather coverage ({s["unknown_exposure_miles"]} mi unknown).'
                for s in all_scenarios
            ],
        }

    best_route = preferred_scenario['best_route']
    benefits = []
    trade_offs = []
    unavailable_notes = []

    if baseline_scenario and preferred_scenario['scenario_id'] != baseline_scenario['scenario_id']:
        base_route = baseline_scenario['best_route']
        sev_diff = round(
            base_route['severe_exposure_miles'] - preferred_scenario['severe_exposure_miles'], 2
        )
        high_diff = round(
            base_route['high_exposure_miles'] - preferred_scenario['high_exposure_miles'], 2
        )
        risk_diff = (
            round(base_route['risk_score'] - preferred_scenario['risk_score'], 1)
            if base_route['risk_score'] is not None and preferred_scenario['risk_score'] is not None
            else None
        )

        if sev_diff > 0:
            benefits.append(
                f'Reduces severe-risk exposure by {sev_diff} mi compared to departing at 0h.'
            )
        if high_diff > 0:
            benefits.append(
                f'Reduces high-risk exposure by {high_diff} mi compared to departing at 0h.'
            )
        if risk_diff is not None and risk_diff > 0:
            benefits.append(
                f'Lowers average checkpoint risk score by {risk_diff} points (from {base_route["risk_score"]} to {preferred_scenario["risk_score"]}).'
            )

        trade_offs.append(
            f'Delaying departure by +{preferred_scenario["offset_hours"]}h shifts arrival to {preferred_scenario["estimated_arrival_datetime"]}.'
        )
    else:
        benefits.append(
            f'Current departure time ({preferred_scenario["display_label"]}) already offers the best available weather-risk profile without delaying dispatch.'
        )

    if preferred_scenario['severe_exposure_miles'] > 0:
        trade_offs.append(
            f'Still retains {preferred_scenario["severe_exposure_miles"]} mi of severe-risk exposure requiring heightened caution.'
        )
    if preferred_scenario['high_exposure_miles'] > 0:
        trade_offs.append(
            f'Includes {preferred_scenario["high_exposure_miles"]} mi of high-risk exposure.'
        )
    if preferred_scenario['unknown_exposure_miles'] > 0:
        unavailable_notes.append(
            f'{preferred_scenario["unknown_exposure_miles"]} mi have unavailable forecast coverage ({preferred_scenario["best_route_weather_coverage_percentage"]}% covered).'
        )

    for s in all_scenarios:
        if s['availability_status'] == 'UNAVAILABLE':
            unavailable_notes.append(
                f'{s["display_label"]} exceeds available Open-Meteo forecast coverage ({s["best_route_weather_coverage_percentage"]}% covered).'
            )

    if benefits:
        explanation = (
            f'{preferred_scenario["display_label"]} ({best_route["route_name"]}) is preferred: '
            f'{benefits[0]}'
        )
    else:
        explanation = (
            f'{preferred_scenario["display_label"]} ({best_route["route_name"]}) ranks highest '
            f'across weather exposure and forecast coverage criteria.'
        )

    return {
        'explanation': explanation,
        'benefits': benefits,
        'trade_offs': trade_offs,
        'unavailable_notes': unavailable_notes,
    }


def evaluate_departure_scenarios(
    routes,
    departure_datetime,
    checkpoints_by_route=None,
    load_profile=None,
    scenario_offsets=None,
    rec_config=None,
):
    """
    Evaluate multiple departure-time scenarios across all route alternatives using
    Phase 3 Open-Meteo forecasting, Phase 4 risk scoring, and Phase 5 exposure rules.
    """
    cfg = rec_config or get_recommendation_config()
    thresholds = cfg['thresholds']
    _validate_thresholds(thresholds)

    advisor_cfg = cfg.get('departure_advisor', {})
    default_offsets = advisor_cfg.get('default_offsets', [0, 1, 2, 4, 6, 12])
    max_offset_hours = advisor_cfg.get('max_offset_hours', 72)

    if not isinstance(routes, list) or not routes:
        raise InvalidRouteEvaluationInputError(
            'At least one route is required to evaluate departure scenarios.',
            error_code='empty_routes',
        )

    offsets = default_offsets if scenario_offsets is None else scenario_offsets
    if not isinstance(offsets, list) or not offsets:
        raise InvalidRouteEvaluationInputError('scenario_offsets must be a non-empty list of integers.')

    seen_offsets = set()
    validated_offsets = []
    for offset in offsets:
        if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0 or offset > max_offset_hours:
            raise InvalidRouteEvaluationInputError(
                f'Scenario offset "{offset}" must be an integer between 0 and {max_offset_hours} hours.'
            )
        if offset in seen_offsets:
            raise InvalidRouteEvaluationInputError(
                f'Duplicate scenario offset "{offset}" is not allowed.'
            )
        seen_offsets.add(offset)
        validated_offsets.append(offset)

    profile_info = resolve_load_profile(load_profile=load_profile)
    cp_map = checkpoints_by_route if isinstance(checkpoints_by_route, dict) else {}

    seen_route_ids = set()
    normalized_routes = []
    for idx, route in enumerate(routes):
        if not isinstance(route, dict):
            raise InvalidRouteEvaluationInputError(f'Route at index {idx} must be an object.')
        route_id = route.get('route_id')
        if not isinstance(route_id, str) or not route_id.strip():
            raise InvalidRouteEvaluationInputError(f'Route at index {idx} is missing a valid route_id.')
        route_id = route_id.strip()
        if route_id in seen_route_ids:
            raise InvalidRouteEvaluationInputError(
                f'Duplicate route_id "{route_id}" found.',
                error_code='duplicate_route_id',
            )
        seen_route_ids.add(route_id)

        distance_miles = route.get('distance_miles')
        if (
            isinstance(distance_miles, bool)
            or not isinstance(distance_miles, (int, float))
            or not math.isfinite(distance_miles)
            or float(distance_miles) <= 0
        ):
            raise InvalidRouteEvaluationInputError(
                f'Route "{route_id}" must include a positive distance_miles value.'
            )

        route_copy = dict(route)
        route_copy['route_id'] = route_id
        route_copy['route_name'] = (route.get('route_name') or route_id).strip()
        if route_id in cp_map and route_copy.get('checkpoints') is None:
            route_copy['checkpoints'] = cp_map[route_id]
        normalized_routes.append(route_copy)

    user_tz = departure_datetime.tzinfo or timezone.utc
    base_utc = departure_datetime.astimezone(timezone.utc)

    prefetched_coords = []
    for rt in normalized_routes:
        route_duration = _extract_duration_seconds(rt, rt['route_id'])
        route_cps = _resolve_route_checkpoints(rt, departure_datetime, route_duration)
        for cp in route_cps:
            prefetched_coords.append((cp['latitude'], cp['longitude']))
    prefetched_batch = fetch_hourly_forecasts_batch_with_errors(prefetched_coords)

    scenarios = []
    for offset_hours in validated_offsets:
        # Always compute offset from original departure_datetime (never cumulative).
        scenario_departure_dt = (base_utc + timedelta(hours=offset_hours)).astimezone(user_tz)

        route_results = [
            _evaluate_route_for_scenario(
                route_data=rt,
                scenario_departure_dt=scenario_departure_dt,
                profile_info=profile_info,
                rec_config=cfg,
                prefetched_batch=prefetched_batch,
            )
            for rt in normalized_routes
        ]

        ranked_routes = sorted(route_results, key=lambda r: _ranking_key(r, thresholds))
        best_route = ranked_routes[0]

        if best_route['assessment_status'] == 'UNAVAILABLE':
            scenario_assessment_status = 'UNAVAILABLE'
            availability_status = 'UNAVAILABLE'
        elif any(r['assessment_status'] == 'PARTIAL' for r in ranked_routes):
            scenario_assessment_status = 'PARTIAL'
            availability_status = 'PARTIAL'
        else:
            scenario_assessment_status = 'ASSESSED'
            availability_status = 'AVAILABLE'

        scenarios.append(
            {
                'scenario_id': f'offset_{offset_hours}h',
                'offset_hours': offset_hours,
                'display_label': _format_offset_label(offset_hours),
                'departure_datetime': scenario_departure_dt.isoformat(),
                'estimated_arrival_datetime': best_route['estimated_arrival_datetime'],
                'availability_status': availability_status,
                'assessment_status': scenario_assessment_status,
                'recommendation_status': best_route['recommendation_status'],
                'best_route_id': best_route['route_id'],
                'best_route_name': best_route['route_name'],
                'risk_score': best_route['risk_score'],
                'max_risk_score': best_route['max_risk_score'],
                'risk_level': best_route['risk_level'],
                'severe_exposure_miles': best_route['severe_exposure_miles'],
                'high_exposure_miles': best_route['high_exposure_miles'],
                'moderate_exposure_miles': best_route['moderate_exposure_miles'],
                'low_exposure_miles': best_route['low_exposure_miles'],
                'unknown_exposure_miles': best_route['unknown_exposure_miles'],
                'best_route_weather_coverage_percentage': best_route['weather_coverage_percentage'],
                'best_route': best_route,
                'routes': ranked_routes,
            }
        )

    def _scenario_sort_key(scenario):
        best = scenario['best_route']
        insufficient = (
            1
            if (
                best['weather_coverage_percentage']
                < thresholds['min_conditional_weather_coverage_pct']
                or best['risk_score'] is None
            )
            else 0
        )
        avg_risk = round(best['risk_score'], 2) if best['risk_score'] is not None else float('inf')
        return (
            insufficient,
            round(best['severe_exposure_miles'], 2),
            round(best['high_exposure_miles'], 2),
            round(best['exposure']['overall_risk_exposure_index'], 2),
            round(best['unknown_exposure_miles'], 2),
            avg_risk,
            round(best['duration_minutes'], 2),
            scenario['offset_hours'],
        )

    ranked_scenarios = sorted(scenarios, key=_scenario_sort_key)
    preferred = ranked_scenarios[0]

    overall_status = preferred['recommendation_status']
    recommended_scenario_id = (
        None if overall_status == 'NO_RECOMMENDATION' else preferred['scenario_id']
    )

    baseline_scenario = next((s for s in scenarios if s['offset_hours'] == 0), scenarios[0])
    narrative = _build_scenario_narrative(
        preferred_scenario=preferred,
        baseline_scenario=baseline_scenario,
        all_scenarios=scenarios,
        status=overall_status,
    )

    rank_lookup = {s['scenario_id']: idx + 1 for idx, s in enumerate(ranked_scenarios)}
    for s in scenarios:
        s['rank'] = rank_lookup[s['scenario_id']]
        s['is_recommended'] = s['scenario_id'] == recommended_scenario_id
        # Remove internal duplicate helper key before serializing HTTP JSON.
        s.pop('best_route', None)

    return {
        'recommended_scenario_id': recommended_scenario_id,
        'recommendation_status': overall_status,
        'recommendation_explanation': narrative['explanation'],
        'benefits': narrative['benefits'],
        'trade_offs': narrative['trade_offs'],
        'unavailable_notes': narrative['unavailable_notes'],
        'load_profile': profile_info['profile_key'],
        'base_departure_datetime': departure_datetime.isoformat(),
        'scenario_offsets': validated_offsets,
        'criteria': {
            'priority_order': [
                'sufficient_weather_coverage',
                'lowest_severe_exposure_miles',
                'lowest_high_exposure_miles',
                'lowest_overall_risk_exposure_index',
                'lowest_unknown_exposure_miles',
                'lowest_average_risk_score',
                'shortest_duration_minutes',
                'earliest_departure_offset_tie_breaker',
            ],
            'thresholds': thresholds,
        },
        'disclaimer': (
            f'{RECOMMENDATION_DISCLAIMER} Departure advisor results are weather-based '
            'decision-support comparisons and do not certify truck-legal routing.'
        ),
        'scenarios': scenarios,
    }
