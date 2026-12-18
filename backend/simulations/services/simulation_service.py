"""Isolated What-If Simulation Engine reusing Phase 3-5 services."""

import math
import uuid
from copy import deepcopy
from datetime import datetime, timedelta, timezone

from recommendations.configuration import get_recommendation_config
from recommendations.services.recommendation_engine import (
    RECOMMENDATION_DISCLAIMER,
    evaluate_route_recommendations,
)
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk, assess_route_risk
from simulations.configuration import (
    MAX_DEPARTURE_DELAY_HOURS,
    MIN_DEPARTURE_DELAY_HOURS,
    WEATHER_OVERRIDE_SPECS,
)
from simulations.exceptions import InvalidSimulationInputError
from weather.exceptions import WeatherError
from weather.serializers import parse_iso_datetime
from weather.services.open_meteo_service import (
    fetch_hourly_forecasts_batch,
    fetch_hourly_forecasts_batch_with_errors,
    quantize_coordinate,
    validate_lat_lon,
)
from weather.services.weather_checkpoint_service import (
    calculate_checkpoint_arrival_time,
    generate_route_checkpoints,
)
from weather.services.weather_matching_service import match_forecast_to_arrival

SIMULATION_DISCLAIMER = (
    f'{RECOMMENDATION_DISCLAIMER} What-If simulation results reflect hypothetical '
    'overrides and forecast models for decision support only and never guarantee '
    'safe driving conditions.'
)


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
            raise InvalidSimulationInputError(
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
            raise InvalidSimulationInputError(
                f'Route "{route_id}" has an invalid duration_minutes value.'
            )
        return float(dur_m) * 60.0

    raise InvalidSimulationInputError(
        f'Route "{route_id}" must provide positive duration_seconds or duration_minutes.'
    )


def _validate_weather_overrides(raw_overrides):
    if raw_overrides is None:
        return {}
    if not isinstance(raw_overrides, dict):
        raise InvalidSimulationInputError('weather_overrides must be an object.')

    normalized = {}
    for raw_key, raw_value in raw_overrides.items():
        if raw_key not in WEATHER_OVERRIDE_SPECS:
            supported = ', '.join(sorted(WEATHER_OVERRIDE_SPECS.keys()))
            raise InvalidSimulationInputError(
                f'Unsupported weather override "{raw_key}". Supported keys: {supported}.',
                error_code='invalid_weather_override_key',
            )

        if (
            isinstance(raw_value, bool)
            or not isinstance(raw_value, (int, float))
            or not math.isfinite(raw_value)
        ):
            raise InvalidSimulationInputError(
                f'Weather override "{raw_key}" must be a finite numeric value.',
                error_code='invalid_weather_override_value',
            )

        spec = WEATHER_OVERRIDE_SPECS[raw_key]
        val = float(raw_value)
        if val < spec['min'] or val > spec['max']:
            raise InvalidSimulationInputError(
                f'{spec["label"]} override ({val} {spec["unit"]}) must be between '
                f'{spec["min"]} and {spec["max"]} {spec["unit"]}.',
                error_code='invalid_weather_override_value',
            )

        target_field = spec['target']
        if target_field in normalized and normalized[target_field]['value'] != val:
            raise InvalidSimulationInputError(
                f'Conflicting override values supplied for "{target_field}".'
            )

        normalized[target_field] = {
            'source_key': raw_key,
            'target_field': target_field,
            'label': spec['label'],
            'unit': spec['unit'],
            'value': round(val, 2),
        }

    return normalized


def _resolve_baseline_route_checkpoints(route_data, baseline_cp_map, baseline_departure_dt):
    route_id = route_data['route_id']
    distance_miles = float(route_data['distance_miles'])
    duration_seconds = _extract_duration_seconds(route_data, route_id)

    raw_cps = baseline_cp_map.get(route_id)
    if raw_cps is None:
        raw_cps = route_data.get('checkpoints')

    if raw_cps is None:
        if baseline_departure_dt is None:
            raise InvalidSimulationInputError(
                f'Route "{route_id}" has no baseline checkpoints and no departure_datetime '
                'was supplied to generate them.'
            )
        generated = generate_route_checkpoints(
            route_id=route_id,
            geometry=route_data.get('geometry'),
            distance_miles=distance_miles,
            duration_seconds=duration_seconds,
            departure_datetime=baseline_departure_dt,
        )
        forecasts_map = fetch_hourly_forecasts_batch(
            [(cp['latitude'], cp['longitude']) for cp in generated['checkpoints']]
        )
        resolved = []
        for cp in generated['checkpoints']:
            arrival_dt = cp.pop('_arrival_dt')
            qkey = quantize_coordinate(cp['latitude'], cp['longitude'])
            forecast_payload = forecasts_map[qkey]
            weather = match_forecast_to_arrival(forecast_payload, arrival_dt)
            resolved.append({**cp, 'weather': weather})
        return resolved

    if not isinstance(raw_cps, list) or not raw_cps:
        raise InvalidSimulationInputError(
            f'Checkpoints for route "{route_id}" must be a non-empty list.'
        )

    sanitized = []
    for idx, cp in enumerate(raw_cps, start=1):
        if not isinstance(cp, dict):
            raise InvalidSimulationInputError(
                f'Checkpoint at index {idx - 1} for route "{route_id}" must be an object.'
            )
        lat, lon = validate_lat_lon(cp.get('latitude'), cp.get('longitude'))
        dist = cp.get('distance_from_origin_miles')
        if isinstance(dist, bool) or not isinstance(dist, (int, float)) or not math.isfinite(dist):
            raise InvalidSimulationInputError(
                f'Checkpoint #{idx} for route "{route_id}" is missing distance_from_origin_miles.'
            )
        if float(dist) < 0 or float(dist) > (distance_miles * 1.05 + 0.5):
            raise InvalidSimulationInputError(
                f'Checkpoint #{idx} distance ({dist} mi) exceeds route "{route_id}" bounds.'
            )

        order = cp.get('checkpoint_order', idx)
        cp_id = cp.get('checkpoint_id') or f'checkpoint_{order}'
        weather = deepcopy(cp.get('weather')) if isinstance(cp.get('weather'), dict) else {'available': False}
        sanitized.append(
            {
                'checkpoint_id': str(cp_id),
                'checkpoint_order': order,
                'latitude': lat,
                'longitude': lon,
                'distance_from_origin_miles': round(float(dist), 2),
                'estimated_arrival_time': cp.get('estimated_arrival_time'),
                'weather': weather,
            }
        )

    return sanitized


def _evaluate_route_snapshot(
    route_data,
    checkpoints,
    load_profile_key,
    profile_info,
):
    route_id = route_data['route_id']
    risk_result = assess_route_risk(
        route_id=route_id,
        checkpoints=checkpoints,
        load_profile=load_profile_key,
    )

    # Re-attach weather and simulation provenance flags without mutating input checkpoints.
    enriched_checkpoints = []
    for src_cp, assessed_cp in zip(checkpoints, risk_result['checkpoints']):
        enriched_checkpoints.append(
            {
                **assessed_cp,
                'weather': deepcopy(src_cp.get('weather') or {'available': False}),
                'weather_source': src_cp.get('weather_source', 'BASELINE'),
                'is_simulated_override': bool(src_cp.get('is_simulated_override', False)),
                'overridden_fields': deepcopy(src_cp.get('overridden_fields', {})),
            }
        )

    return {
        'route_id': route_id,
        'route_name': route_data['route_name'],
        'distance_miles': round(float(route_data['distance_miles']), 2),
        'duration_minutes': round(_extract_duration_seconds(route_data, route_id) / 60.0, 2),
        'geometry': deepcopy(route_data['geometry']),
        'route_summary': risk_result['route_summary'],
        'hotspots': risk_result['hotspots'],
        'hotspot_summary': risk_result['hotspot_summary'],
        'weather_confidence': risk_result['weather_confidence'],
        'checkpoints': enriched_checkpoints,
    }


def _determine_outcome_label(base_rec, sim_rec, base_route, sim_route):
    if (
        base_rec['recommendation_status'] == 'NO_RECOMMENDATION'
        or sim_rec['recommendation_status'] == 'NO_RECOMMENDATION'
        or not base_route
        or not sim_route
        or base_route['average_risk_score'] is None
        or sim_route['average_risk_score'] is None
    ):
        return 'INSUFFICIENT DATA'

    sev_diff = round(
        sim_route['severe_exposure_miles'] - base_route['severe_exposure_miles'], 2
    )
    high_diff = round(
        sim_route['high_exposure_miles'] - base_route['high_exposure_miles'], 2
    )
    score_diff = round(
        sim_route['average_risk_score'] - base_route['average_risk_score'], 1
    )

    if sev_diff > 0 or (sev_diff == 0 and high_diff > 0) or (sev_diff == 0 and high_diff == 0 and score_diff > 0):
        return 'WORSENED'
    if sev_diff < 0 or (sev_diff == 0 and high_diff < 0) or (sev_diff == 0 and high_diff == 0 and score_diff < 0):
        return 'IMPROVED'
    return 'UNCHANGED'


def _build_simulation_explanation(
    changes_applied,
    affected_cp_count,
    baseline_eval,
    simulated_eval,
    outcome_label,
    risk_score_change,
    severe_change,
    high_change,
    preferred_changed,
):
    parts = []
    if changes_applied:
        parts.append(f'Applied simulation changes: {", ".join(changes_applied)}.')
    else:
        parts.append('No parameter changes were applied; simulated scenario matches baseline.')

    if affected_cp_count > 0:
        parts.append(f'Updated {affected_cp_count} checkpoint assessment(s).')

    if outcome_label == 'INSUFFICIENT DATA':
        parts.append(
            'Outcome is marked INSUFFICIENT DATA because weather coverage is below the '
            'minimum threshold for reliable comparison.'
        )
    else:
        if risk_score_change is not None:
            direction = (
                f'increased by +{risk_score_change}'
                if risk_score_change > 0
                else f'decreased by {abs(risk_score_change)}'
                if risk_score_change < 0
                else 'remained unchanged'
            )
            parts.append(
                f'Preferred-route average risk score {direction} points '
                f'(severe exposure delta: {severe_change:+} mi, high exposure delta: {high_change:+} mi).'
            )
        if preferred_changed:
            parts.append(
                f'Preferred route changed from {baseline_eval["recommended_route_id"]} '
                f'({baseline_eval["recommendation_status"]}) to '
                f'{simulated_eval["recommended_route_id"]} '
                f'({simulated_eval["recommendation_status"]}).'
            )
        else:
            parts.append(
                f'Preferred route remained {simulated_eval["recommended_route_id"]} '
                f'({simulated_eval["recommendation_status"]}).'
            )

    return ' '.join(parts)


def run_what_if_simulation(
    routes,
    baseline_assessments=None,
    simulation_name=None,
    selected_route_ids=None,
    load_profile=None,
    departure_delay_hours=0,
    weather_overrides=None,
    affected_checkpoint_ids=None,
    apply_to_all_checkpoints=True,
):
    """
    Execute an isolated What-If simulation comparing baseline vs modified route risks.

    Never mutates caller inputs or cached weather records, and recalculates all risk
    scores and recommendations exclusively on the backend.
    """
    if not isinstance(routes, list) or not routes:
        raise InvalidSimulationInputError(
            'At least one route is required to run a simulation.',
            error_code='empty_routes',
        )

    baseline_meta = deepcopy(baseline_assessments) if isinstance(baseline_assessments, dict) else {}
    baseline_cp_map = baseline_meta.get('checkpoints_by_route')
    if not isinstance(baseline_cp_map, dict):
        baseline_cp_map = {}

    raw_base_dt = baseline_meta.get('departure_datetime')
    baseline_departure_dt = None
    if isinstance(raw_base_dt, datetime):
        baseline_departure_dt = raw_base_dt if raw_base_dt.tzinfo else raw_base_dt.replace(tzinfo=timezone.utc)
    elif isinstance(raw_base_dt, str) and raw_base_dt.strip():
        try:
            baseline_departure_dt = parse_iso_datetime(raw_base_dt, field_name='departure_datetime')
        except Exception as exc:
            raise InvalidSimulationInputError(str(exc)) from exc

    if isinstance(departure_delay_hours, bool) or not isinstance(departure_delay_hours, int):
        raise InvalidSimulationInputError('departure_delay_hours must be an integer.')
    if (
        departure_delay_hours < MIN_DEPARTURE_DELAY_HOURS
        or departure_delay_hours > MAX_DEPARTURE_DELAY_HOURS
    ):
        raise InvalidSimulationInputError(
            f'departure_delay_hours must be between {MIN_DEPARTURE_DELAY_HOURS} '
            f'and {MAX_DEPARTURE_DELAY_HOURS} hours.'
        )

    if departure_delay_hours > 0 and baseline_departure_dt is None:
        raise InvalidSimulationInputError(
            'baseline_assessments.departure_datetime is required when applying a departure delay.'
        )

    baseline_profile_key = baseline_meta.get('load_profile') or 'STANDARD_TRUCK'
    baseline_profile_info = resolve_load_profile(baseline_profile_key)

    simulated_profile_key = load_profile or baseline_profile_info['profile_key']
    simulated_profile_info = resolve_load_profile(simulated_profile_key)

    normalized_overrides = _validate_weather_overrides(weather_overrides)

    # Validate route selection
    route_by_id = {}
    ordered_routes = []
    for idx, rt in enumerate(routes):
        if not isinstance(rt, dict):
            raise InvalidSimulationInputError(f'Route at index {idx} must be an object.')
        rid = rt.get('route_id')
        if not isinstance(rid, str) or not rid.strip():
            raise InvalidSimulationInputError(f'Route at index {idx} is missing route_id.')
        rid = rid.strip()
        if rid in route_by_id:
            raise InvalidSimulationInputError(f'Duplicate route_id "{rid}" supplied.')

        dist = rt.get('distance_miles')
        if isinstance(dist, bool) or not isinstance(dist, (int, float)) or not math.isfinite(dist) or float(dist) <= 0:
            raise InvalidSimulationInputError(f'Route "{rid}" requires a positive distance_miles.')
        _extract_duration_seconds(rt, rid)

        rt_copy = deepcopy(rt)
        rt_copy['route_id'] = rid
        rt_copy['route_name'] = (rt.get('route_name') or rid).strip()
        route_by_id[rid] = rt_copy
        ordered_routes.append(rt_copy)

    if selected_route_ids is not None:
        if not isinstance(selected_route_ids, list) or not selected_route_ids:
            raise InvalidSimulationInputError('selected_route_ids must be a non-empty list when supplied.')
        filtered_routes = []
        for rid in selected_route_ids:
            if rid not in route_by_id:
                raise InvalidSimulationInputError(f'Selected route_id "{rid}" was not found in routes.')
            filtered_routes.append(route_by_id[rid])
        target_routes = filtered_routes
    else:
        target_routes = ordered_routes

    # Resolve & evaluate immutable baseline snapshot
    baseline_route_inputs = []
    all_checkpoint_ids = set()

    for rt in target_routes:
        base_cps = _resolve_baseline_route_checkpoints(rt, baseline_cp_map, baseline_departure_dt)
        for cp in base_cps:
            all_checkpoint_ids.add(cp['checkpoint_id'])
            cp['weather_source'] = (
                'BASELINE' if cp['weather'].get('available') else 'UNAVAILABLE'
            )
            cp['is_simulated_override'] = False
            cp['overridden_fields'] = {}

        baseline_route_inputs.append(
            _evaluate_route_snapshot(
                route_data=rt,
                checkpoints=base_cps,
                load_profile_key=baseline_profile_info['profile_key'],
                profile_info=baseline_profile_info,
            )
        )

    target_cp_set = set()
    if not apply_to_all_checkpoints:
        if normalized_overrides and (
            not isinstance(affected_checkpoint_ids, list) or not affected_checkpoint_ids
        ):
            raise InvalidSimulationInputError(
                'affected_checkpoint_ids must be non-empty when apply_to_all_checkpoints is false and weather_overrides are set.'
            )
        if isinstance(affected_checkpoint_ids, list):
            for cid in affected_checkpoint_ids:
                if cid not in all_checkpoint_ids:
                    raise InvalidSimulationInputError(
                        f'Checkpoint ID "{cid}" does not exist on the selected route(s).'
                    )
                target_cp_set.add(cid)

    # Compute simulated departure datetime if delayed
    if baseline_departure_dt is not None:
        user_tz = baseline_departure_dt.tzinfo or timezone.utc
        simulated_departure_dt = (
            baseline_departure_dt.astimezone(timezone.utc)
            + timedelta(hours=departure_delay_hours)
        ).astimezone(user_tz)
    else:
        simulated_departure_dt = None

    # Build isolated simulated checkpoints
    delayed_batch = None
    if departure_delay_hours > 0:
        delayed_coords = [
            (cp['latitude'], cp['longitude'])
            for base_snapshot in baseline_route_inputs
            for cp in base_snapshot['checkpoints']
        ]
        delayed_batch = fetch_hourly_forecasts_batch_with_errors(delayed_coords)

    simulated_route_inputs = []
    total_affected_checkpoints = 0

    for rt, base_snapshot in zip(target_routes, baseline_route_inputs):
        distance_miles = float(rt['distance_miles'])
        duration_seconds = _extract_duration_seconds(rt, rt['route_id'])
        sim_cps = []
        upstream_errors = []

        for base_cp in base_snapshot['checkpoints']:
            sim_cp = deepcopy(base_cp)
            sim_cp.pop('risk_assessment', None)
            base_weather = deepcopy(base_cp.get('weather') or {'available': False})

            # Step 1: Apply departure delay forecast lookup if delay > 0
            if departure_delay_hours > 0:
                new_arrival_dt = calculate_checkpoint_arrival_time(
                    departure_datetime=simulated_departure_dt,
                    total_duration_seconds=duration_seconds,
                    distance_from_origin_miles=float(base_cp['distance_from_origin_miles']),
                    total_distance_miles=distance_miles,
                )
                sim_cp['estimated_arrival_time'] = new_arrival_dt.isoformat()
                try:
                    qkey = quantize_coordinate(base_cp['latitude'], base_cp['longitude'])
                    forecast_payload = delayed_batch['forecasts'].get(qkey)
                    if forecast_payload is None:
                        raise delayed_batch['errors'].get(qkey) or WeatherError()
                    sim_weather = match_forecast_to_arrival(forecast_payload, new_arrival_dt)
                except WeatherError as exc:
                    upstream_errors.append(exc)
                    sim_weather = _unavailable_weather(exc.message)
                weather_source = (
                    'FORECAST_SHIFTED' if sim_weather.get('available') else 'UNAVAILABLE'
                )
            else:
                sim_weather = deepcopy(base_weather)
                weather_source = (
                    'BASELINE' if sim_weather.get('available') else 'UNAVAILABLE'
                )

            # Step 2: Apply hypothetical weather overrides to targeted checkpoints only
            is_targeted = apply_to_all_checkpoints or (
                base_cp['checkpoint_id'] in target_cp_set
            )
            overridden_fields = {}

            if normalized_overrides and is_targeted:
                for target_field, spec in normalized_overrides.items():
                    orig_val = base_weather.get(target_field) if base_weather.get('available') else None
                    sim_weather[target_field] = spec['value']
                    overridden_fields[target_field] = {
                        'label': spec['label'],
                        'unit': spec['unit'],
                        'original': orig_val,
                        'simulated': spec['value'],
                        'status': 'SIMULATED',
                    }
                sim_weather['available'] = True
                sim_cp['is_simulated_override'] = True
                sim_cp['overridden_fields'] = overridden_fields
                weather_source = (
                    'FORECAST_SHIFTED_AND_SIMULATED'
                    if departure_delay_hours > 0
                    else 'SIMULATED_OVERRIDE'
                )
            else:
                sim_cp['is_simulated_override'] = False
                sim_cp['overridden_fields'] = {}

            if (
                departure_delay_hours > 0
                or sim_cp['is_simulated_override']
                or simulated_profile_info['profile_key'] != baseline_profile_info['profile_key']
            ):
                total_affected_checkpoints += 1

            sim_cp['weather'] = sim_weather
            sim_cp['weather_source'] = weather_source
            sim_cps.append(sim_cp)

        if (
            departure_delay_hours > 0
            and upstream_errors
            and len(upstream_errors) == len(base_snapshot['checkpoints'])
        ):
            raise upstream_errors[0]

        simulated_route_inputs.append(
            _evaluate_route_snapshot(
                route_data=rt,
                checkpoints=sim_cps,
                load_profile_key=simulated_profile_info['profile_key'],
                profile_info=simulated_profile_info,
            )
        )

    rec_cfg = get_recommendation_config()
    baseline_eval = evaluate_route_recommendations(
        routes=baseline_route_inputs,
        load_profile=baseline_profile_info['profile_key'],
        config=rec_cfg,
    )
    simulated_eval = evaluate_route_recommendations(
        routes=simulated_route_inputs,
        load_profile=simulated_profile_info['profile_key'],
        config=rec_cfg,
    )

    base_ranked_map = {r['route_id']: r for r in baseline_eval['ranked_routes']}
    sim_ranked_map = {r['route_id']: r for r in simulated_eval['ranked_routes']}

    # Primary comparison focuses on baseline's preferred route vs its simulated state
    # (and falls back to rank #1 if NO_RECOMMENDATION).
    focus_route_id = (
        baseline_eval['recommended_route_id']
        or baseline_eval['ranked_routes'][0]['route_id']
    )
    base_focus = base_ranked_map.get(focus_route_id)
    sim_focus = sim_ranked_map.get(focus_route_id)

    risk_score_change = (
        round(sim_focus['average_risk_score'] - base_focus['average_risk_score'], 1)
        if base_focus
        and sim_focus
        and base_focus['average_risk_score'] is not None
        and sim_focus['average_risk_score'] is not None
        else None
    )
    severe_change = (
        round(
            sim_focus['severe_exposure_miles'] - base_focus['severe_exposure_miles'], 2
        )
        if base_focus and sim_focus
        else None
    )
    high_change = (
        round(sim_focus['high_exposure_miles'] - base_focus['high_exposure_miles'], 2)
        if base_focus and sim_focus
        else None
    )
    unknown_change = (
        round(
            sim_focus['unknown_exposure_miles'] - base_focus['unknown_exposure_miles'], 2
        )
        if base_focus and sim_focus
        else None
    )

    outcome_label = _determine_outcome_label(
        baseline_eval, simulated_eval, base_focus, sim_focus
    )
    preferred_changed = (
        baseline_eval['recommended_route_id'] != simulated_eval['recommended_route_id']
    )

    per_route_comparison = []
    for rt in target_routes:
        rid = rt['route_id']
        br = base_ranked_map[rid]
        sr = sim_ranked_map[rid]
        r_outcome = _determine_outcome_label(
            {'recommendation_status': br['recommendation_status']},
            {'recommendation_status': sr['recommendation_status']},
            br,
            sr,
        )
        per_route_comparison.append(
            {
                'route_id': rid,
                'route_name': rt['route_name'],
                'outcome_label': r_outcome,
                'baseline_rank': br['rank'],
                'simulated_rank': sr['rank'],
                'baseline_status': br['recommendation_status'],
                'simulated_status': sr['recommendation_status'],
                'baseline_risk_score': br['average_risk_score'],
                'simulated_risk_score': sr['average_risk_score'],
                'risk_score_change': (
                    round(sr['average_risk_score'] - br['average_risk_score'], 1)
                    if br['average_risk_score'] is not None
                    and sr['average_risk_score'] is not None
                    else None
                ),
                'baseline_severe_exposure_miles': br['severe_exposure_miles'],
                'simulated_severe_exposure_miles': sr['severe_exposure_miles'],
                'severe_exposure_change_miles': round(
                    sr['severe_exposure_miles'] - br['severe_exposure_miles'], 2
                ),
                'baseline_high_exposure_miles': br['high_exposure_miles'],
                'simulated_high_exposure_miles': sr['high_exposure_miles'],
                'high_exposure_change_miles': round(
                    sr['high_exposure_miles'] - br['high_exposure_miles'], 2
                ),
                'baseline_unknown_exposure_miles': br['unknown_exposure_miles'],
                'simulated_unknown_exposure_miles': sr['unknown_exposure_miles'],
                'unknown_exposure_change_miles': round(
                    sr['unknown_exposure_miles'] - br['unknown_exposure_miles'], 2
                ),
            }
        )

    changes_applied = []
    if simulated_profile_info['profile_key'] != baseline_profile_info['profile_key']:
        changes_applied.append(
            f'Load profile {baseline_profile_info["profile_key"]} -> {simulated_profile_info["profile_key"]}'
        )
    if departure_delay_hours > 0:
        changes_applied.append(f'Departure delay +{departure_delay_hours}h')
    for spec in normalized_overrides.values():
        scope = 'all checkpoints' if apply_to_all_checkpoints else f'{len(target_cp_set)} checkpoint(s)'
        changes_applied.append(
            f'{spec["label"]} overridden to {spec["value"]} {spec["unit"]} ({scope})'
        )

    explanation = _build_simulation_explanation(
        changes_applied=changes_applied,
        affected_cp_count=total_affected_checkpoints,
        baseline_eval=baseline_eval,
        simulated_eval=simulated_eval,
        outcome_label=outcome_label,
        risk_score_change=risk_score_change,
        severe_change=severe_change or 0.0,
        high_change=high_change or 0.0,
        preferred_changed=preferred_changed,
    )

    clean_name = (
        simulation_name.strip()
        if isinstance(simulation_name, str) and simulation_name.strip()
        else 'Custom What-If Simulation'
    )

    return {
        'simulation_id': f'sim_{uuid.uuid4().hex[:10]}',
        'simulation_name': clean_name,
        'inputs_summary': {
            'changes_applied': changes_applied,
            'baseline_load_profile': baseline_profile_info['profile_key'],
            'simulated_load_profile': simulated_profile_info['profile_key'],
            'departure_delay_hours': departure_delay_hours,
            'weather_overrides': {
                k: {'label': v['label'], 'value': v['value'], 'unit': v['unit']}
                for k, v in normalized_overrides.items()
            },
            'apply_to_all_checkpoints': apply_to_all_checkpoints,
            'affected_checkpoint_ids': sorted(target_cp_set) if not apply_to_all_checkpoints else [],
            'affected_checkpoint_count': total_affected_checkpoints,
        },
        'baseline': {
            'departure_datetime': baseline_departure_dt.isoformat()
            if baseline_departure_dt
            else None,
            'load_profile': baseline_profile_info['profile_key'],
            'recommended_route_id': baseline_eval['recommended_route_id'],
            'recommendation_status': baseline_eval['recommendation_status'],
            'ranked_routes': baseline_eval['ranked_routes'],
            'routes': baseline_route_inputs,
        },
        'simulated': {
            'departure_datetime': simulated_departure_dt.isoformat()
            if simulated_departure_dt
            else None,
            'load_profile': simulated_profile_info['profile_key'],
            'recommended_route_id': simulated_eval['recommended_route_id'],
            'recommendation_status': simulated_eval['recommendation_status'],
            'ranked_routes': simulated_eval['ranked_routes'],
            'routes': simulated_route_inputs,
        },
        'comparison': {
            'focus_route_id': focus_route_id,
            'outcome_label': outcome_label,
            'risk_score_change': risk_score_change,
            'severe_exposure_change_miles': severe_change,
            'high_exposure_change_miles': high_change,
            'unknown_exposure_change_miles': unknown_change,
            'baseline_preferred_route_id': baseline_eval['recommended_route_id'],
            'simulated_preferred_route_id': simulated_eval['recommended_route_id'],
            'preferred_route_changed': preferred_changed,
            'baseline_recommendation_status': baseline_eval['recommendation_status'],
            'simulated_recommendation_status': simulated_eval['recommendation_status'],
            'per_route': per_route_comparison,
            'explanation': explanation,
        },
        'disclaimer': SIMULATION_DISCLAIMER,
    }
