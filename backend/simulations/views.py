"""REST API view for What-If route weather & load simulations."""

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from history.services.history_service import save_simulation_history
from recommendations.exceptions import RecommendationError
from risk_engine.exceptions import RiskEngineError
from simulations.exceptions import SimulationError
from simulations.services.simulation_service import run_what_if_simulation
from simulations.simulation_serializers import WhatIfSimulationRequestSerializer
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
    if isinstance(errors, list) and errors:
        return str(errors[0])
    if not isinstance(errors, dict):
        return 'Invalid simulation parameters.'
    for messages in errors.values():
        if isinstance(messages, list) and messages:
            return str(messages[0])
        if isinstance(messages, dict):
            nested = _first_serializer_error(messages)
            if nested:
                return nested
    return 'Invalid simulation parameters.'


class WhatIfSimulationView(APIView):
    """POST /api/simulations/what-if/"""

    def post(self, request):
        serializer = WhatIfSimulationRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        raw_profile = data.get('load_profile')
        load_profile = raw_profile.strip() if isinstance(raw_profile, str) and raw_profile.strip() else None

        try:
            result = run_what_if_simulation(
                routes=data['routes'],
                baseline_assessments=data.get('baseline_assessments'),
                simulation_name=data.get('simulation_name'),
                selected_route_ids=data.get('selected_route_ids'),
                load_profile=load_profile,
                departure_delay_hours=data.get('departure_delay_hours', 0),
                weather_overrides=data.get('weather_overrides'),
                affected_checkpoint_ids=data.get('affected_checkpoint_ids'),
                apply_to_all_checkpoints=data.get('apply_to_all_checkpoints', True),
            )
        except (SimulationError, RecommendationError, RiskEngineError, WeatherError) as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error running What-If simulation.')
            return _error_response(
                'An unexpected error occurred while executing the simulation.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        history_meta = {}
        if request.user.is_authenticated:
            try:
                sim_record = save_simulation_history(
                    user=request.user,
                    simulation_result=result,
                    origin=request.data.get('origin') or '',
                    destination=request.data.get('destination') or '',
                    route_history_id=request.data.get('route_history_id'),
                )
                if sim_record:
                    history_meta['simulation_history_id'] = sim_record.id
            except Exception:
                logger.exception('Failed to save simulation history for authenticated user.')

        return Response(
            {
                'status': 'success',
                **result,
                **history_meta,
            },
            status=status.HTTP_200_OK,
        )
