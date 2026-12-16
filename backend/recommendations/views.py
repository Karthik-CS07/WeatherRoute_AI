"""REST API view for evaluating and ranking route recommendations."""

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from recommendations.exceptions import RecommendationError
from recommendations.serializers import (
    EvaluateDepartureAdvisorRequestSerializer,
    EvaluateRecommendationsRequestSerializer,
)
from recommendations.services.departure_advisor_service import evaluate_departure_scenarios
from recommendations.services.recommendation_engine import evaluate_route_recommendations
from risk_engine.exceptions import RiskEngineError
from weather.exceptions import WeatherError

logger = logging.getLogger(__name__)


def _error_response(message, status_code, error_code='validation_error', details=None):
    payload = {
        'status': 'error',
        'error_code': error_code,
        'message': message,
    }
    if details:
        payload['details'] = details
    return Response(payload, status=status_code)


def _first_serializer_error(errors):
    for messages in errors.values():
        if isinstance(messages, list) and messages:
            return str(messages[0])
        if isinstance(messages, dict):
            nested = _first_serializer_error(messages)
            if nested:
                return nested
    return 'Invalid request parameters.'


class EvaluateRecommendationsView(APIView):
    """POST /api/recommendations/evaluate/"""

    def post(self, request):
        serializer = EvaluateRecommendationsRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        load_profile = (data.get('load_profile') or '').strip() or 'STANDARD_TRUCK'

        try:
            evaluation = evaluate_route_recommendations(
                routes=data['routes'],
                load_profile=load_profile,
            )
        except RecommendationError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error evaluating route recommendations.')
            return _error_response(
                'An unexpected error occurred while evaluating route recommendations.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                **evaluation,
            },
            status=status.HTTP_200_OK,
        )


class EvaluateDepartureAdvisorView(APIView):
    """POST /api/departure-advisor/evaluate/"""

    def post(self, request):
        serializer = EvaluateDepartureAdvisorRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        load_profile = (data.get('load_profile') or '').strip() or 'STANDARD_TRUCK'

        try:
            result = evaluate_departure_scenarios(
                routes=data['routes'],
                departure_datetime=data['departure_datetime'],
                checkpoints_by_route=data.get('checkpoints_by_route'),
                load_profile=load_profile,
                scenario_offsets=data.get('scenario_offsets'),
            )
        except (RecommendationError, RiskEngineError, WeatherError) as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error evaluating departure time scenarios.')
            return _error_response(
                'An unexpected error occurred while evaluating departure time scenarios.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                **result,
            },
            status=status.HTTP_200_OK,
        )
