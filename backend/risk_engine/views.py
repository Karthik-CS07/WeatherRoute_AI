"""REST API views for route-level and checkpoint-level weather risk assessment."""

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from history.services.history_service import (
    build_compact_confidence_summary,
    build_compact_risk_summary,
    update_or_save_route_history,
)
from risk_engine.configuration import get_hotspot_config, get_risk_config
from risk_engine.exceptions import RiskEngineError
from risk_engine.serializers import (
    AssessCheckpointRiskRequestSerializer,
    AssessRouteRiskRequestSerializer,
    HotspotsRequestSerializer,
)
from risk_engine.services.hotspot_service import identify_route_hotspots
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk, assess_route_risk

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
    if isinstance(errors, list) and errors:
        return str(errors[0])
    if not isinstance(errors, dict):
        return 'Invalid request parameters.'
    for messages in errors.values():
        if isinstance(messages, list) and messages:
            return str(messages[0])
        if isinstance(messages, dict):
            nested = _first_serializer_error(messages)
            if nested:
                return nested
    return 'Invalid request parameters.'


class AssessRouteRiskView(APIView):
    """POST /api/risk/assess-route/"""

    def post(self, request):
        serializer = AssessRouteRiskRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data

        try:
            assessment = assess_route_risk(
                route_id=data['route_id'],
                checkpoints=data['checkpoints'],
                load_profile=data.get('load_profile'),
                vehicle_type=data.get('vehicle_type'),
                cargo_type=data.get('cargo_type'),
                load_weight_lbs=data.get('load_weight_lbs'),
                high_profile_cargo=data.get('high_profile_cargo', False),
            )
        except RiskEngineError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error assessing route risk.')
            return _error_response(
                'An unexpected error occurred while assessing route weather risk.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        history_meta = {}
        if request.user.is_authenticated:
            try:
                saved = update_or_save_route_history(
                    user=request.user,
                    route_history_id=request.data.get('route_history_id'),
                    origin=request.data.get('origin') or '',
                    destination=request.data.get('destination') or '',
                    departure_datetime=request.data.get('departure_datetime'),
                    load_profile=assessment['load_profile']['profile_key'],
                    selected_route_id=data['route_id'],
                    selected_route_name=request.data.get('route_name') or '',
                    distance_miles=request.data.get('distance_miles'),
                    duration_minutes=request.data.get('duration_minutes'),
                    assessment_summary={'assessed_route_id': data['route_id']},
                    weather_risk_summary=build_compact_risk_summary(
                        assessment.get('route_summary'),
                        assessment.get('hotspot_summary'),
                    ),
                    weather_confidence_summary=build_compact_confidence_summary(
                        assessment.get('weather_confidence')
                    ),
                )
                if saved:
                    history_meta['route_history_id'] = saved.id
            except Exception:
                logger.exception('Failed to update route history after risk assessment.')

        return Response(
            {
                'status': 'success',
                'message': 'Route weather risk assessment completed.',
                **assessment,
                **history_meta,
            },
            status=status.HTTP_200_OK,
        )


class AssessCheckpointRiskView(APIView):
    """POST /api/risk/assess-checkpoint/"""

    def post(self, request):
        serializer = AssessCheckpointRiskRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        cfg = get_risk_config()

        try:
            profile_info = resolve_load_profile(
                load_profile=data.get('load_profile'),
                vehicle_type=data.get('vehicle_type'),
                cargo_type=data.get('cargo_type'),
                load_weight_lbs=data.get('load_weight_lbs'),
                high_profile_cargo=data.get('high_profile_cargo', False),
                config=cfg,
            )
            result = assess_checkpoint_risk(data.get('weather'), profile_info, cfg)
        except RiskEngineError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error assessing checkpoint risk.')
            return _error_response(
                'An unexpected error occurred while assessing checkpoint risk.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'checkpoint_id': data.get('checkpoint_id') or 'checkpoint_1',
                'load_profile_details': {
                    'profile_key': profile_info['profile_key'],
                    'label': profile_info['label'],
                    'is_default': profile_info['is_default'],
                },
                'risk_assessment': result,
            },
            status=status.HTTP_200_OK,
        )


class HotspotsAnalysisView(APIView):
    """POST /api/risk/hotspots/"""

    def post(self, request):
        serializer = HotspotsRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        hs_cfg = get_hotspot_config()
        if data.get('max_grouping_gap_miles') is not None:
            hs_cfg['max_grouping_gap_miles'] = data['max_grouping_gap_miles']

        try:
            hotspot_result = identify_route_hotspots(
                route_id=data.get('route_id') or 'route_1',
                checkpoints=data['checkpoints'],
                load_profile=data.get('load_profile'),
                hotspot_config=hs_cfg,
                require_coordinates=True,
            )
        except RiskEngineError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error identifying route risk hotspots.')
            return _error_response(
                'An unexpected error occurred while identifying weather-risk hotspots.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'message': 'Route weather-risk hotspot analysis completed.',
                **hotspot_result,
            },
            status=status.HTTP_200_OK,
        )
