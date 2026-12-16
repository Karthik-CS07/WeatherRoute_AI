"""Calculate route-level weather risk exposure distances from ordered checkpoints."""

import math

from recommendations.configuration import get_recommendation_config
from recommendations.exceptions import (
    InvalidRecommendationConfigError,
    InvalidRouteEvaluationInputError,
)

VALID_RISK_LEVELS = ('LOW', 'MODERATE', 'HIGH', 'SEVERE', 'UNKNOWN')


def _validate_positive_number(value, field_name):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise InvalidRouteEvaluationInputError(f'{field_name} must be a positive number.')
    num = float(value)
    if not math.isfinite(num) or num <= 0:
        raise InvalidRouteEvaluationInputError(f'{field_name} must be greater than 0.')
    return num


def _validate_checkpoint_list(checkpoints, total_distance_miles):
    if not isinstance(checkpoints, list) or not checkpoints:
        raise InvalidRouteEvaluationInputError(
            'Each route must include a non-empty list of assessed checkpoints.',
            error_code='missing_risk_assessments',
        )

    validated = []
    prev_order = None
    prev_distance = None

    for idx, cp in enumerate(checkpoints):
        if not isinstance(cp, dict):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint at index {idx} must be an object.'
            )

        order = cp.get('checkpoint_order', idx + 1)
        if isinstance(order, bool) or not isinstance(order, int) or order < 1:
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint at index {idx} has an invalid checkpoint_order.'
            )
        if prev_order is not None and order <= prev_order:
            raise InvalidRouteEvaluationInputError(
                'Checkpoint ordering is inconsistent (checkpoint_order must strictly increase).',
                error_code='inconsistent_checkpoint_ordering',
            )
        prev_order = order

        dist = cp.get('distance_from_origin_miles')
        if isinstance(dist, bool) or not isinstance(dist, (int, float)) or not math.isfinite(dist):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{order} is missing a valid numeric distance_from_origin_miles.'
            )
        dist_val = float(dist)
        if dist_val < 0 or dist_val > (total_distance_miles * 1.05 + 0.5):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{order} distance ({dist_val} mi) is outside valid route bounds.',
                error_code='inconsistent_checkpoint_ordering',
            )
        if prev_distance is not None and dist_val < prev_distance:
            raise InvalidRouteEvaluationInputError(
                'Checkpoint distances must be non-decreasing along the route.',
                error_code='inconsistent_checkpoint_ordering',
            )
        prev_distance = dist_val

        assessment = cp.get('risk_assessment')
        if not isinstance(assessment, dict):
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{order} is missing risk_assessment data.',
                error_code='missing_risk_assessments',
            )

        risk_level = assessment.get('risk_level')
        if risk_level not in VALID_RISK_LEVELS:
            raise InvalidRouteEvaluationInputError(
                f'Checkpoint #{order} has invalid risk_level "{risk_level}".'
            )

        score = assessment.get('overall_risk_score')
        if risk_level == 'UNKNOWN':
            if score is not None:
                raise InvalidRouteEvaluationInputError(
                    f'Checkpoint #{order} with UNKNOWN risk_level cannot carry a numeric score.'
                )
        else:
            if (
                isinstance(score, bool)
                or not isinstance(score, (int, float))
                or not math.isfinite(score)
                or not (0 <= float(score) <= 100)
            ):
                raise InvalidRouteEvaluationInputError(
                    f'Checkpoint #{order} has an invalid overall_risk_score ({score}).'
                )

        validated.append(
            {
                'checkpoint_id': cp.get('checkpoint_id') or f'checkpoint_{order}',
                'checkpoint_order': order,
                'distance_from_origin_miles': min(dist_val, total_distance_miles),
                'risk_level': risk_level,
                'overall_risk_score': float(score) if score is not None else None,
            }
        )

    return validated


def calculate_route_risk_exposure(checkpoints, total_distance_miles, config=None):
    """
    Estimate route exposure miles per risk level using Voronoi midpoint partitioning.

    Total exposure across all risk levels (including UNKNOWN) sums to total_distance_miles.
    """
    cfg = config or get_recommendation_config()
    exposure_weights = cfg.get('exposure_weights', {})
    for level in ('SEVERE', 'HIGH', 'MODERATE', 'LOW'):
        if level not in exposure_weights or exposure_weights[level] < 0:
            raise InvalidRecommendationConfigError(
                f'Invalid exposure weight configured for {level}.'
            )

    total_miles = _validate_positive_number(total_distance_miles, 'distance_miles')
    ordered = _validate_checkpoint_list(checkpoints, total_miles)

    raw_exposure = {level: 0.0 for level in VALID_RISK_LEVELS}
    n = len(ordered)

    if n == 1:
        only_level = ordered[0]['risk_level']
        raw_exposure[only_level] = total_miles
        estimation_note = (
            'Exposure distance estimated from a single checkpoint across the full route.'
        )
    else:
        distances = [cp['distance_from_origin_miles'] for cp in ordered]
        for idx, cp in enumerate(ordered):
            start_mile = 0.0 if idx == 0 else (distances[idx - 1] + distances[idx]) / 2.0
            end_mile = (
                total_miles
                if idx == n - 1
                else (distances[idx] + distances[idx + 1]) / 2.0
            )
            segment_miles = max(0.0, end_mile - start_mile)
            raw_exposure[cp['risk_level']] += segment_miles

        starts_near_origin = distances[0] <= 1.0
        ends_near_dest = (total_miles - distances[-1]) <= 1.0
        if not (starts_near_origin and ends_near_dest):
            estimation_note = (
                'Exposure distances were interpolated using midpoint boundaries; '
                'checkpoints do not span the exact origin-to-destination endpoints.'
            )
        else:
            estimation_note = (
                'Exposure distances estimated via midpoint intervals between ordered route checkpoints.'
            )

    # Round buckets cleanly while guaranteeing the sum never exceeds total_miles.
    rounded = {level: round(raw_exposure[level], 2) for level in VALID_RISK_LEVELS}
    total_rounded = round(sum(rounded.values()), 2)
    diff = round(round(total_miles, 2) - total_rounded, 2)
    if diff != 0:
        largest_level = max(VALID_RISK_LEVELS, key=lambda lvl: rounded[lvl])
        rounded[largest_level] = round(max(0.0, rounded[largest_level] + diff), 2)

    known_miles = round(max(0.0, total_miles - rounded['UNKNOWN']), 2)
    weather_coverage_pct = round(min(100.0, (known_miles / total_miles) * 100.0), 1)

    overall_risk_exposure_index = round(
        rounded['SEVERE'] * float(exposure_weights['SEVERE'])
        + rounded['HIGH'] * float(exposure_weights['HIGH'])
        + rounded['MODERATE'] * float(exposure_weights['MODERATE'])
        + rounded['LOW'] * float(exposure_weights['LOW']),
        2,
    )

    available_scores = [
        cp['overall_risk_score']
        for cp in ordered
        if cp['overall_risk_score'] is not None
    ]
    average_risk_score = (
        round(sum(available_scores) / len(available_scores), 1)
        if available_scores
        else None
    )
    max_risk_score = round(max(available_scores), 1) if available_scores else None

    return {
        'severe_exposure_miles': rounded['SEVERE'],
        'high_exposure_miles': rounded['HIGH'],
        'moderate_exposure_miles': rounded['MODERATE'],
        'low_exposure_miles': rounded['LOW'],
        'unknown_exposure_miles': rounded['UNKNOWN'],
        'overall_risk_exposure_index': overall_risk_exposure_index,
        'total_route_miles': round(total_miles, 2),
        'weather_coverage_percentage': weather_coverage_pct,
        'average_risk_score': average_risk_score,
        'max_risk_score': max_risk_score,
        'checkpoint_count': n,
        'available_checkpoint_count': len(available_scores),
        'estimation_note': estimation_note,
    }
