"""Deterministic priority-based route comparison and recommendation engine."""

from recommendations.configuration import get_recommendation_config
from recommendations.exceptions import InvalidRecommendationConfigError
from recommendations.services.recommendation_explanation import build_route_explanations
from recommendations.services.route_comparison import prepare_routes_for_comparison
from risk_engine.services.hotspot_service import identify_route_hotspots
from weather.services.confidence_service import assess_route_weather_confidence

RECOMMENDATION_DISCLAIMER = (
    'WeatherRoute AI recommendations are weather-based decision-support suggestions '
    'and never guarantee road safety. They do not replace official DOT advisories, '
    'road restrictions, vehicle safety inspections, or professional driver judgment.'
)


def _validate_thresholds(thresholds):
    required = (
        'max_recommended_severe_exposure_miles',
        'max_recommended_high_exposure_miles',
        'min_recommended_weather_coverage_pct',
        'min_conditional_weather_coverage_pct',
        'max_recommended_average_risk_score',
    )
    for key in required:
        if key not in thresholds or not isinstance(thresholds[key], (int, float)):
            raise InvalidRecommendationConfigError(f'Missing or invalid threshold "{key}".')

    if thresholds['max_recommended_severe_exposure_miles'] < 0:
        raise InvalidRecommendationConfigError(
            'max_recommended_severe_exposure_miles cannot be negative.'
        )
    if thresholds['max_recommended_high_exposure_miles'] < 0:
        raise InvalidRecommendationConfigError(
            'max_recommended_high_exposure_miles cannot be negative.'
        )
    if not (
        0
        <= thresholds['min_conditional_weather_coverage_pct']
        <= thresholds['min_recommended_weather_coverage_pct']
        <= 100
    ):
        raise InvalidRecommendationConfigError(
            'Weather coverage percentage thresholds must satisfy 0 <= conditional <= recommended <= 100.'
        )


def _determine_route_status(route, thresholds):
    exp = route['exposure']
    coverage = route['weather_coverage_percentage']
    avg_score = route['average_risk_score']

    if coverage < thresholds['min_conditional_weather_coverage_pct'] or avg_score is None:
        return 'NO_RECOMMENDATION'

    meets_recommended = (
        exp['severe_exposure_miles'] <= thresholds['max_recommended_severe_exposure_miles']
        and exp['high_exposure_miles'] <= thresholds['max_recommended_high_exposure_miles']
        and coverage >= thresholds['min_recommended_weather_coverage_pct']
        and avg_score <= thresholds['max_recommended_average_risk_score']
    )
    if meets_recommended:
        return 'RECOMMENDED'

    return 'CONDITIONAL'


def _ranking_key(route, thresholds):
    exp = route['exposure']
    insufficient_data = (
        1
        if (
            route['weather_coverage_percentage']
            < thresholds['min_conditional_weather_coverage_pct']
            or route['average_risk_score'] is None
        )
        else 0
    )
    avg_score = (
        round(route['average_risk_score'], 2)
        if route['average_risk_score'] is not None
        else float('inf')
    )
    return (
        insufficient_data,
        round(exp['severe_exposure_miles'], 2),
        round(exp['high_exposure_miles'], 2),
        round(exp['overall_risk_exposure_index'], 2),
        round(exp['unknown_exposure_miles'], 2),
        avg_score,
        round(route['duration_minutes'], 2),
        round(route['distance_miles'], 2),
        route['route_id'],
    )


def evaluate_route_recommendations(routes, load_profile=None, config=None):
    """
    Compare, rank, and evaluate actual route alternatives deterministically.
    """
    cfg = config or get_recommendation_config()
    thresholds = cfg.get('thresholds', {})
    _validate_thresholds(thresholds)

    prepared = prepare_routes_for_comparison(routes, config=cfg)

    for route in prepared:
        route['recommendation_status'] = _determine_route_status(route, thresholds)

    ranked = sorted(prepared, key=lambda r: _ranking_key(r, thresholds))
    preferred = ranked[0]

    overall_status = preferred['recommendation_status']
    recommended_route_id = (
        None if overall_status == 'NO_RECOMMENDATION' else preferred['route_id']
    )

    if overall_status == 'RECOMMENDED':
        if len(ranked) == 1:
            top_message = (
                f'{preferred["route_name"]} meets configured weather and coverage criteria '
                f'(only 1 genuine route available).'
            )
        else:
            top_message = (
                f'{preferred["route_name"]} is the preferred available route based on '
                f'lower weather-risk exposure and sufficient forecast coverage.'
            )
    elif overall_status == 'CONDITIONAL':
        top_message = (
            f'{preferred["route_name"]} is the preferred available route, but carries '
            f'elevated weather risk or incomplete forecast coverage requiring caution.'
        )
    else:
        top_message = (
            'No route meets minimum weather data coverage criteria for a recommendation.'
        )

    raw_routes_by_id = {
        str(r.get('route_id', '')).strip(): r
        for r in routes
        if isinstance(r, dict) and r.get('route_id')
    }

    ranked_output = []
    for idx, route in enumerate(ranked, start=1):
        exp = route['exposure']
        narrative = build_route_explanations(
            route=route,
            rank=idx,
            all_routes=ranked,
            preferred_route=preferred,
            thresholds=thresholds,
        )

        raw_route = raw_routes_by_id.get(route['route_id'], {})
        raw_cps = raw_route.get('checkpoints') or []
        hotspot_res = identify_route_hotspots(
            route_id=route['route_id'],
            checkpoints=raw_cps,
            load_profile=load_profile,
            require_coordinates=False,
        )
        has_weather_payloads = any(isinstance(cp.get('weather'), dict) for cp in raw_cps)
        weather_confidence = (
            assess_route_weather_confidence(
                route_id=route['route_id'],
                checkpoints=raw_cps,
                require_coordinates=False,
            )
            if has_weather_payloads
            else raw_route.get('weather_confidence')
        )

        ranked_output.append(
            {
                'route_id': route['route_id'],
                'route_name': route['route_name'],
                'rank': idx,
                'recommendation_status': route['recommendation_status'],
                'is_preferred': idx == 1 and overall_status != 'NO_RECOMMENDATION',
                'distance_miles': route['distance_miles'],
                'duration_minutes': route['duration_minutes'],
                'average_risk_score': route['average_risk_score'],
                'max_risk_score': route['max_risk_score'],
                'weather_coverage_percentage': route['weather_coverage_percentage'],
                'risk_exposure': exp,
                'severe_exposure_miles': exp['severe_exposure_miles'],
                'high_exposure_miles': exp['high_exposure_miles'],
                'moderate_exposure_miles': exp['moderate_exposure_miles'],
                'low_exposure_miles': exp['low_exposure_miles'],
                'unknown_exposure_miles': exp['unknown_exposure_miles'],
                'hotspots': hotspot_res['hotspots'],
                'hotspot_summary': hotspot_res['hotspot_summary'],
                'weather_confidence': weather_confidence,
                'explanation': narrative['explanation'],
                'trade_offs': narrative['trade_offs'],
            }
        )

    return {
        'recommendation_status': overall_status,
        'recommended_route_id': recommended_route_id,
        'message': top_message,
        'routes_evaluated': len(ranked_output),
        'load_profile': load_profile or 'STANDARD_TRUCK',
        'criteria': {
            'priority_order': [
                'sufficient_weather_coverage',
                'lowest_severe_exposure_miles',
                'lowest_high_exposure_miles',
                'lowest_overall_risk_exposure_index',
                'lowest_unknown_exposure_miles',
                'lowest_average_risk_score',
                'shortest_duration_minutes',
                'shortest_distance_miles',
                'route_id_tie_breaker',
            ],
            'thresholds': thresholds,
        },
        'disclaimer': RECOMMENDATION_DISCLAIMER,
        'ranked_routes': ranked_output,
    }
