"""Services for compact, deduplicated, user-isolated history persistence."""

import hashlib
import json
from datetime import datetime, timedelta, timezone

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone as django_timezone

from history.models import RecommendationHistory, RouteHistory, SimulationHistory

MAX_JSON_PAYLOAD_BYTES = 65536
DEDUP_WINDOW_SECONDS = 120


def _compute_hash(payload):
    serialized = json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode('utf-8')).hexdigest()


def _validate_json_size(data, label):
    encoded = json.dumps(data, default=str).encode('utf-8')
    if len(encoded) > MAX_JSON_PAYLOAD_BYTES:
        raise ValidationError(
            f'{label} exceeds the maximum allowed snapshot size ({MAX_JSON_PAYLOAD_BYTES} bytes).'
        )
    return data


def _parse_optional_dt(value):
    if value is None or value == '':
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        text = value.strip()
        if text.endswith('Z'):
            text = text[:-1] + '+00:00'
        try:
            dt = datetime.fromisoformat(text)
        except ValueError:
            return None
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return None


def _truncate_text(value, max_len=255, fallback=''):
    if not isinstance(value, str):
        return fallback
    cleaned = value.strip()
    return cleaned[:max_len] if cleaned else fallback


def build_compact_route_summary(routes):
    """Extract compact route metrics without duplicating large geometry arrays."""
    if not isinstance(routes, list):
        return {'route_count': 0, 'routes': []}
    compact = []
    for r in routes[:5]:
        if not isinstance(r, dict):
            continue
        compact.append(
            {
                'route_id': r.get('route_id'),
                'route_name': r.get('route_name'),
                'distance_miles': r.get('distance_miles'),
                'duration_minutes': r.get('duration_minutes'),
                'estimated_arrival_time': r.get('estimated_arrival_time'),
            }
        )
    return {'route_count': len(routes), 'routes': compact}


def build_compact_confidence_summary(confidence_data):
    """Extract compact weather confidence summary without storing every raw slot."""
    if not isinstance(confidence_data, dict):
        return {}
    return {
        'overall_confidence_score': confidence_data.get('overall_confidence_score'),
        'overall_confidence_level': confidence_data.get('overall_confidence_level'),
        'insufficient_data': bool(confidence_data.get('insufficient_data')),
        'usable_checkpoint_count': confidence_data.get('usable_checkpoint_count'),
        'total_checkpoints': confidence_data.get('total_checkpoints'),
        'usable_coverage_percentage': confidence_data.get('usable_coverage_percentage'),
        'top_reduction_reasons': (confidence_data.get('top_reduction_reasons') or [])[:3],
    }


def build_compact_risk_summary(route_summary, hotspot_summary=None):
    """Extract compact weather-risk & hotspot summary."""
    risk = {}
    if isinstance(route_summary, dict):
        risk = {
            'total_checkpoints': route_summary.get('total_checkpoints'),
            'available_assessment_count': route_summary.get('available_assessment_count'),
            'available_assessment_percentage': route_summary.get('available_assessment_percentage'),
            'average_risk_score': route_summary.get('average_risk_score'),
            'highest_risk_score': route_summary.get('highest_risk_score'),
            'low_risk_count': route_summary.get('low_risk_count'),
            'moderate_risk_count': route_summary.get('moderate_risk_count'),
            'high_risk_count': route_summary.get('high_risk_count'),
            'severe_risk_count': route_summary.get('severe_risk_count'),
            'unknown_risk_count': route_summary.get('unknown_risk_count'),
        }
    if isinstance(hotspot_summary, dict):
        risk['hotspots'] = {
            'total_hotspots': hotspot_summary.get('total_hotspots'),
            'severe_hotspot_count': hotspot_summary.get('severe_hotspot_count'),
            'high_hotspot_count': hotspot_summary.get('high_hotspot_count'),
            'highest_severity': hotspot_summary.get('highest_severity'),
        }
    return risk


def save_route_history(
    *,
    user,
    origin,
    destination,
    departure_datetime=None,
    load_profile='STANDARD_TRUCK',
    selected_route_id='',
    selected_route_name='',
    distance_miles=None,
    duration_minutes=None,
    route_summary=None,
    assessment_summary=None,
    weather_risk_summary=None,
    weather_confidence_summary=None,
):
    """Save or reuse a recent identical RouteHistory record for an authenticated user."""
    if not user or not user.is_authenticated:
        return None

    clean_origin = _truncate_text(origin, 255, 'Origin')
    clean_dest = _truncate_text(destination, 255, 'Destination')
    parsed_dep = _parse_optional_dt(departure_datetime)
    clean_profile = _truncate_text(load_profile, 64, 'STANDARD_TRUCK')

    r_summary = _validate_json_size(route_summary or {}, 'route_summary')
    a_summary = _validate_json_size(assessment_summary or {}, 'assessment_summary')
    wr_summary = _validate_json_size(weather_risk_summary or {}, 'weather_risk_summary')
    wc_summary = _validate_json_size(weather_confidence_summary or {}, 'weather_confidence_summary')

    req_hash = _compute_hash(
        {
            'type': 'route',
            'origin': clean_origin.lower(),
            'destination': clean_dest.lower(),
            'departure_datetime': parsed_dep.isoformat() if parsed_dep else None,
            'load_profile': clean_profile,
            'selected_route_id': selected_route_id or '',
            'distance_miles': distance_miles,
            'duration_minutes': duration_minutes,
            'weather_risk_summary': wr_summary,
        }
    )

    cutoff = django_timezone.now() - timedelta(seconds=DEDUP_WINDOW_SECONDS)
    with transaction.atomic():
        existing = (
            RouteHistory.objects.filter(
                user=user,
                request_hash=req_hash,
                created_at__gte=cutoff,
            )
            .order_by('-created_at')
            .first()
        )
        if existing:
            return existing

        return RouteHistory.objects.create(
            user=user,
            origin=clean_origin,
            destination=clean_dest,
            departure_datetime=parsed_dep,
            load_profile=clean_profile,
            selected_route_id=_truncate_text(selected_route_id, 64, ''),
            selected_route_name=_truncate_text(selected_route_name, 128, ''),
            distance_miles=distance_miles,
            duration_minutes=duration_minutes,
            route_summary=r_summary,
            assessment_summary=a_summary,
            weather_risk_summary=wr_summary,
            weather_confidence_summary=wc_summary,
            request_hash=req_hash,
        )


def _parse_optional_int(value):
    if value is None or value == '' or isinstance(value, bool):
        return None
    try:
        parsed = int(value)
        return parsed if parsed > 0 else None
    except (TypeError, ValueError):
        return None


def update_or_save_route_history(
    *,
    user,
    route_history_id=None,
    origin='',
    destination='',
    departure_datetime=None,
    load_profile='STANDARD_TRUCK',
    selected_route_id='',
    selected_route_name='',
    distance_miles=None,
    duration_minutes=None,
    route_summary=None,
    assessment_summary=None,
    weather_risk_summary=None,
    weather_confidence_summary=None,
):
    """Update an existing owned RouteHistory snapshot or create a new deduplicated record."""
    if not user or not user.is_authenticated:
        return None

    r_summary = _validate_json_size(route_summary or {}, 'route_summary')
    a_summary = _validate_json_size(assessment_summary or {}, 'assessment_summary')
    wr_summary = _validate_json_size(weather_risk_summary or {}, 'weather_risk_summary')
    wc_summary = _validate_json_size(weather_confidence_summary or {}, 'weather_confidence_summary')

    parsed_route_history_id = _parse_optional_int(route_history_id)
    if parsed_route_history_id is not None:
        with transaction.atomic():
            owned = RouteHistory.objects.filter(id=parsed_route_history_id, user=user).first()
            if owned:
                owned.load_profile = _truncate_text(load_profile, 64, owned.load_profile)
                if selected_route_id:
                    owned.selected_route_id = _truncate_text(selected_route_id, 64, '')
                if selected_route_name:
                    owned.selected_route_name = _truncate_text(selected_route_name, 128, '')
                if distance_miles is not None:
                    owned.distance_miles = distance_miles
                if duration_minutes is not None:
                    owned.duration_minutes = duration_minutes
                if r_summary:
                    owned.route_summary = r_summary
                if a_summary:
                    owned.assessment_summary = a_summary
                if wr_summary:
                    owned.weather_risk_summary = wr_summary
                if wc_summary:
                    owned.weather_confidence_summary = wc_summary
                owned.save()
                return owned

    if not origin or not destination:
        return None

    return save_route_history(
        user=user,
        origin=origin,
        destination=destination,
        departure_datetime=departure_datetime,
        load_profile=load_profile,
        selected_route_id=selected_route_id,
        selected_route_name=selected_route_name,
        distance_miles=distance_miles,
        duration_minutes=duration_minutes,
        route_summary=r_summary,
        assessment_summary=a_summary,
        weather_risk_summary=wr_summary,
        weather_confidence_summary=wc_summary,
    )


def save_recommendation_history(
    *,
    user,
    evaluation_result,
    origin='',
    destination='',
    departure_datetime=None,
    route_history=None,
    route_history_id=None,
):
    """Persist RecommendationHistory (plus linked RouteHistory when context exists)."""
    if not user or not user.is_authenticated or not isinstance(evaluation_result, dict):
        return None, None

    ranked = evaluation_result.get('ranked_routes') or []
    preferred_id = evaluation_result.get('recommended_route_id')
    preferred_route = (
        next((r for r in ranked if r.get('route_id') == preferred_id), None)
        or (ranked[0] if ranked else {})
    )

    clean_origin = _truncate_text(origin, 255, '')
    clean_dest = _truncate_text(destination, 255, '')
    parsed_dep = _parse_optional_dt(departure_datetime)
    load_profile = _truncate_text(evaluation_result.get('load_profile'), 64, 'STANDARD_TRUCK')

    if route_history is None and (route_history_id is not None or (clean_origin and clean_dest)):
        route_history = update_or_save_route_history(
            user=user,
            route_history_id=route_history_id,
            origin=clean_origin,
            destination=clean_dest,
            departure_datetime=parsed_dep,
            load_profile=load_profile,
            selected_route_id=preferred_route.get('route_id') or '',
            selected_route_name=preferred_route.get('route_name') or '',
            distance_miles=preferred_route.get('distance_miles'),
            duration_minutes=preferred_route.get('duration_minutes'),
            route_summary=build_compact_route_summary(ranked),
            assessment_summary={
                'routes_evaluated': evaluation_result.get('routes_evaluated'),
                'recommendation_status': evaluation_result.get('recommendation_status'),
            },
            weather_risk_summary={
                'average_risk_score': preferred_route.get('average_risk_score'),
                'max_risk_score': preferred_route.get('max_risk_score'),
                'severe_exposure_miles': preferred_route.get('severe_exposure_miles'),
                'high_exposure_miles': preferred_route.get('high_exposure_miles'),
                'hotspots': {
                    'total_hotspots': (preferred_route.get('hotspot_summary') or {}).get('total_hotspots', 0),
                    'severe_hotspot_count': (preferred_route.get('hotspot_summary') or {}).get('severe_hotspot_count', 0),
                    'high_hotspot_count': (preferred_route.get('hotspot_summary') or {}).get('high_hotspot_count', 0),
                },
            },
            weather_confidence_summary=build_compact_confidence_summary(
                preferred_route.get('weather_confidence')
            ),
        )

    exposure_summary = _validate_json_size(
        {
            'severe_exposure_miles': preferred_route.get('severe_exposure_miles'),
            'high_exposure_miles': preferred_route.get('high_exposure_miles'),
            'moderate_exposure_miles': preferred_route.get('moderate_exposure_miles'),
            'low_exposure_miles': preferred_route.get('low_exposure_miles'),
            'unknown_exposure_miles': preferred_route.get('unknown_exposure_miles'),
            'weather_coverage_percentage': preferred_route.get('weather_coverage_percentage'),
            'routes_evaluated': evaluation_result.get('routes_evaluated'),
            'ranked_routes': [
                {
                    'route_id': r.get('route_id'),
                    'route_name': r.get('route_name'),
                    'rank': r.get('rank'),
                    'recommendation_status': r.get('recommendation_status'),
                    'average_risk_score': r.get('average_risk_score'),
                    'distance_miles': r.get('distance_miles'),
                    'duration_minutes': r.get('duration_minutes'),
                }
                for r in ranked[:5]
            ],
        },
        'exposure_summary',
    )

    rec_status = _truncate_text(
        evaluation_result.get('recommendation_status'), 32, 'NO_RECOMMENDATION'
    )
    explanation_lines = preferred_route.get('explanation') or []
    explanation_text = (
        ' '.join(str(x) for x in explanation_lines)
        if isinstance(explanation_lines, list) and explanation_lines
        else str(evaluation_result.get('message') or '')
    )

    req_hash = _compute_hash(
        {
            'type': 'recommendation',
            'origin': clean_origin.lower(),
            'destination': clean_dest.lower(),
            'departure_datetime': parsed_dep.isoformat() if parsed_dep else None,
            'load_profile': load_profile,
            'recommended_route_id': preferred_id,
            'recommendation_status': rec_status,
            'average_risk_score': preferred_route.get('average_risk_score'),
        }
    )

    cutoff = django_timezone.now() - timedelta(seconds=DEDUP_WINDOW_SECONDS)
    with transaction.atomic():
        existing = (
            RecommendationHistory.objects.filter(
                user=user,
                request_hash=req_hash,
                created_at__gte=cutoff,
            )
            .order_by('-created_at')
            .first()
        )
        if existing:
            return existing, route_history

        rec_record = RecommendationHistory.objects.create(
            user=user,
            route_history=route_history,
            origin=clean_origin,
            destination=clean_dest,
            departure_datetime=parsed_dep,
            load_profile=load_profile,
            recommended_route_id=preferred_id,
            recommended_route_name=_truncate_text(preferred_route.get('route_name'), 128, ''),
            recommendation_status=rec_status,
            average_risk_score=preferred_route.get('average_risk_score'),
            exposure_summary=exposure_summary,
            explanation=explanation_text,
            request_hash=req_hash,
        )
        return rec_record, route_history


def _classify_simulation_type(inputs_summary):
    if not isinstance(inputs_summary, dict):
        return 'CUSTOM'
    has_overrides = bool(inputs_summary.get('weather_overrides'))
    has_delay = (inputs_summary.get('departure_delay_hours') or 0) > 0
    has_load_change = (
        inputs_summary.get('baseline_load_profile')
        != inputs_summary.get('simulated_load_profile')
    )
    active = sum([1 if has_overrides else 0, 1 if has_delay else 0, 1 if has_load_change else 0])
    if active > 1:
        return 'COMBINED'
    if has_overrides:
        return 'WEATHER_OVERRIDE'
    if has_delay:
        return 'DEPARTURE_DELAY'
    if has_load_change:
        return 'LOAD_PROFILE'
    return 'BASELINE_CHECK'


def save_simulation_history(
    *,
    user,
    simulation_result,
    origin='',
    destination='',
    route_history_id=None,
):
    """Persist What-If SimulationHistory for an authenticated user without raw payloads."""
    if not user or not user.is_authenticated or not isinstance(simulation_result, dict):
        return None

    inputs_summary = simulation_result.get('inputs_summary') or {}
    baseline = simulation_result.get('baseline') or {}
    simulated = simulation_result.get('simulated') or {}
    comparison = simulation_result.get('comparison') or {}

    clean_origin = _truncate_text(origin, 255, '')
    clean_dest = _truncate_text(destination, 255, '')

    linked_route = None
    parsed_route_history_id = _parse_optional_int(route_history_id)
    if parsed_route_history_id is not None:
        linked_route = RouteHistory.objects.filter(id=parsed_route_history_id, user=user).first()
    elif clean_origin and clean_dest:
        linked_route = (
            RouteHistory.objects.filter(
                user=user,
                origin__iexact=clean_origin,
                destination__iexact=clean_dest,
            )
            .order_by('-created_at')
            .first()
        )

    sim_type = _classify_simulation_type(inputs_summary)
    sim_name = _truncate_text(
        simulation_result.get('simulation_name'), 150, 'Custom What-If Simulation'
    )
    load_profile = _truncate_text(
        inputs_summary.get('simulated_load_profile') or simulated.get('load_profile'),
        64,
        'STANDARD_TRUCK',
    )
    delay_hours = int(inputs_summary.get('departure_delay_hours') or 0)

    weather_overrides = _validate_json_size(
        inputs_summary.get('weather_overrides') or {}, 'weather_overrides'
    )
    baseline_summary = _validate_json_size(
        {
            'departure_datetime': baseline.get('departure_datetime'),
            'load_profile': baseline.get('load_profile'),
            'recommended_route_id': baseline.get('recommended_route_id'),
            'recommendation_status': baseline.get('recommendation_status'),
        },
        'baseline_summary',
    )
    simulated_summary = _validate_json_size(
        {
            'departure_datetime': simulated.get('departure_datetime'),
            'load_profile': simulated.get('load_profile'),
            'recommended_route_id': simulated.get('recommended_route_id'),
            'recommendation_status': simulated.get('recommendation_status'),
        },
        'simulated_summary',
    )
    comparison_outcome = _validate_json_size(
        {
            'focus_route_id': comparison.get('focus_route_id'),
            'outcome_label': comparison.get('outcome_label'),
            'risk_score_change': comparison.get('risk_score_change'),
            'severe_exposure_change_miles': comparison.get('severe_exposure_change_miles'),
            'high_exposure_change_miles': comparison.get('high_exposure_change_miles'),
            'unknown_exposure_change_miles': comparison.get('unknown_exposure_change_miles'),
            'preferred_route_changed': comparison.get('preferred_route_changed'),
            'baseline_preferred_route_id': comparison.get('baseline_preferred_route_id'),
            'simulated_preferred_route_id': comparison.get('simulated_preferred_route_id'),
            'explanation': comparison.get('explanation'),
        },
        'comparison_outcome',
    )

    req_hash = _compute_hash(
        {
            'type': 'simulation',
            'origin': clean_origin.lower(),
            'destination': clean_dest.lower(),
            'simulation_name': sim_name,
            'simulation_type': sim_type,
            'weather_overrides': weather_overrides,
            'load_profile': load_profile,
            'departure_delay_hours': delay_hours,
            'baseline_summary': baseline_summary,
            'simulated_summary': simulated_summary,
        }
    )

    cutoff = django_timezone.now() - timedelta(seconds=DEDUP_WINDOW_SECONDS)
    with transaction.atomic():
        existing = (
            SimulationHistory.objects.filter(
                user=user,
                request_hash=req_hash,
                created_at__gte=cutoff,
            )
            .order_by('-created_at')
            .first()
        )
        if existing:
            return existing

        return SimulationHistory.objects.create(
            user=user,
            route_history=linked_route,
            origin=clean_origin,
            destination=clean_dest,
            simulation_name=sim_name,
            simulation_type=sim_type,
            weather_overrides=weather_overrides,
            load_profile=load_profile,
            departure_delay_hours=delay_hours,
            baseline_summary=baseline_summary,
            simulated_summary=simulated_summary,
            comparison_outcome=comparison_outcome,
            request_hash=req_hash,
        )
