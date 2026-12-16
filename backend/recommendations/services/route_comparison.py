"""Route normalization, validation, and comparison metrics builder."""

import math

from recommendations.exceptions import InvalidRouteEvaluationInputError
from recommendations.services.risk_exposure_calculator import calculate_route_risk_exposure


def _validate_geometry(geometry, route_id):
    if not isinstance(geometry, dict) or geometry.get('type') != 'LineString':
        raise InvalidRouteEvaluationInputError(
            f'Route "{route_id}" is missing valid GeoJSON LineString geometry.',
            error_code='missing_route_geometry',
        )
    coords = geometry.get('coordinates')
    if not isinstance(coords, list) or len(coords) < 2:
        raise InvalidRouteEvaluationInputError(
            f'Route "{route_id}" geometry must contain at least two coordinate pairs.',
            error_code='missing_route_geometry',
        )


def _extract_duration_minutes(route_data, route_id):
    duration_minutes = route_data.get('duration_minutes')
    duration_seconds = route_data.get('duration_seconds')

    if duration_minutes is not None:
        if (
            isinstance(duration_minutes, bool)
            or not isinstance(duration_minutes, (int, float))
            or not math.isfinite(duration_minutes)
            or float(duration_minutes) <= 0
        ):
            raise InvalidRouteEvaluationInputError(
                f'Route "{route_id}" has an invalid duration_minutes value.'
            )
        return round(float(duration_minutes), 2)

    if duration_seconds is not None:
        if (
            isinstance(duration_seconds, bool)
            or not isinstance(duration_seconds, (int, float))
            or not math.isfinite(duration_seconds)
            or float(duration_seconds) <= 0
        ):
            raise InvalidRouteEvaluationInputError(
                f'Route "{route_id}" has an invalid duration_seconds value.'
            )
        return round(float(duration_seconds) / 60.0, 2)

    raise InvalidRouteEvaluationInputError(
        f'Route "{route_id}" must include positive duration_minutes or duration_seconds.'
    )


def prepare_routes_for_comparison(routes, config=None):
    """
    Validate all route inputs and compute exposure and comparison profiles.
    """
    if not isinstance(routes, list) or not routes:
        raise InvalidRouteEvaluationInputError(
            'At least one route is required for recommendation evaluation.',
            error_code='empty_routes',
        )

    seen_ids = set()
    prepared = []

    for idx, route in enumerate(routes):
        if not isinstance(route, dict):
            raise InvalidRouteEvaluationInputError(
                f'Route at index {idx} must be an object.'
            )

        route_id = route.get('route_id')
        if not isinstance(route_id, str) or not route_id.strip():
            raise InvalidRouteEvaluationInputError(
                f'Route at index {idx} is missing a valid route_id.'
            )
        route_id = route_id.strip()

        if route_id in seen_ids:
            raise InvalidRouteEvaluationInputError(
                f'Duplicate route_id "{route_id}" found in evaluation request.',
                error_code='duplicate_route_id',
            )
        seen_ids.add(route_id)

        route_name = route.get('route_name')
        if not isinstance(route_name, str) or not route_name.strip():
            route_name = route_id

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

        duration_minutes = _extract_duration_minutes(route, route_id)
        _validate_geometry(route.get('geometry'), route_id)

        exposure = calculate_route_risk_exposure(
            checkpoints=route.get('checkpoints'),
            total_distance_miles=float(distance_miles),
            config=config,
        )

        prepared.append(
            {
                'route_id': route_id,
                'route_name': route_name.strip(),
                'distance_miles': round(float(distance_miles), 2),
                'duration_minutes': duration_minutes,
                'exposure': exposure,
                'average_risk_score': exposure['average_risk_score'],
                'max_risk_score': exposure['max_risk_score'],
                'weather_coverage_percentage': exposure['weather_coverage_percentage'],
            }
        )

    return prepared
