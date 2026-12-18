"""REST API views for route weather checkpoints and coordinate forecasts."""

import logging
from datetime import datetime, timezone

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from risk_engine.exceptions import RiskEngineError
from weather.exceptions import WeatherError
from weather.serializers import (
    CoordinateForecastQuerySerializer,
    RouteCheckpointsRequestSerializer,
    RouteForecastRequestSerializer,
    WeatherConfidenceRequestSerializer,
)
from weather.services.confidence_service import assess_route_weather_confidence
from weather.services.open_meteo_service import (
    fetch_hourly_forecast,
    fetch_hourly_forecasts_batch_with_errors,
    quantize_coordinate,
)
from weather.services.route_forecast_service import generate_route_forecast_window
from weather.services.weather_checkpoint_service import generate_route_checkpoints
from weather.services.weather_matching_service import match_forecast_to_arrival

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
    for field, messages in errors.items():
        if isinstance(messages, list) and messages:
            return str(messages[0])
        if isinstance(messages, dict):
            nested = _first_serializer_error(messages)
            if nested:
                return nested
    return 'Invalid request parameters.'


def _unavailable_checkpoint_weather(reason):
    return {
        'available': False,
        'partial_data': False,
        'forecast_time': None,
        'match_offset_minutes': None,
        'within_48h_horizon': False,
        'unavailable_reason': reason,
        'missing_fields': [],
    }


class RouteCheckpointsWeatherView(APIView):
    """POST /api/weather/route-checkpoints/"""

    def post(self, request):
        serializer = RouteCheckpointsRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        route_id = data['route_id']
        departure_dt = data['departure_datetime']

        try:
            checkpoint_result = generate_route_checkpoints(
                route_id=route_id,
                geometry=data['geometry'],
                distance_miles=data['distance_miles'],
                duration_seconds=data['duration_seconds'],
                departure_datetime=departure_dt,
            )
        except WeatherError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error generating route checkpoints.')
            return _error_response(
                'An unexpected error occurred while generating route checkpoints.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        raw_checkpoints = checkpoint_result['checkpoints']
        enriched_checkpoints = []
        upstream_errors = []

        available_count = 0
        partial_count = 0
        unavailable_count = 0

        coordinates = [(cp['latitude'], cp['longitude']) for cp in raw_checkpoints]
        batch_result = fetch_hourly_forecasts_batch_with_errors(coordinates)
        forecasts_map = batch_result['forecasts']
        errors_map = batch_result['errors']

        for checkpoint in raw_checkpoints:
            arrival_dt = checkpoint.pop('_arrival_dt')
            try:
                qkey = quantize_coordinate(checkpoint['latitude'], checkpoint['longitude'])
                forecast_payload = forecasts_map.get(qkey)
                if forecast_payload is not None:
                    weather = match_forecast_to_arrival(forecast_payload, arrival_dt)
                else:
                    exc = errors_map.get(qkey) or WeatherError()
                    upstream_errors.append(exc)
                    weather = _unavailable_checkpoint_weather(exc.message)
            except WeatherError as exc:
                upstream_errors.append(exc)
                weather = _unavailable_checkpoint_weather(exc.message)
            except Exception:
                logger.exception('Unexpected weather matching failure for checkpoint.')
                err = WeatherError(
                    'Unexpected error retrieving weather data for this checkpoint.',
                    status_code=502,
                    error_code='weather_service_unavailable',
                )
                upstream_errors.append(err)
                weather = _unavailable_checkpoint_weather(err.message)

            if weather.get('available'):
                available_count += 1
                if weather.get('partial_data'):
                    partial_count += 1
            else:
                unavailable_count += 1

            enriched_checkpoints.append({**checkpoint, 'weather': weather})

        # If every checkpoint failed strictly due to upstream Open-Meteo errors, return the error.
        if upstream_errors and len(upstream_errors) == len(raw_checkpoints):
            primary_err = upstream_errors[0]
            return _error_response(
                primary_err.message,
                primary_err.status_code,
                error_code=primary_err.error_code,
            )

        confidence_report = assess_route_weather_confidence(
            route_id=route_id,
            checkpoints=enriched_checkpoints,
            require_coordinates=True,
        )
        conf_by_id = {c['checkpoint_id']: c for c in confidence_report['checkpoints']}
        enriched_with_confidence = [
            {**cp, 'data_confidence': conf_by_id.get(cp['checkpoint_id'])}
            for cp in enriched_checkpoints
        ]

        return Response(
            {
                'status': 'success',
                'message': 'Weather checkpoints generated successfully',
                'route_id': route_id,
                'spacing_miles': checkpoint_result['spacing_miles'],
                'checkpoint_count': len(enriched_with_confidence),
                'summary': {
                    'available_count': available_count,
                    'partial_count': partial_count,
                    'unavailable_count': unavailable_count,
                },
                'weather_confidence': confidence_report,
                'checkpoints': enriched_with_confidence,
            },
            status=status.HTTP_200_OK,
        )


class CoordinateForecastView(APIView):
    """GET /api/weather/forecast/?latitude=<lat>&longitude=<lon>&timestamp=<optional>"""

    def get(self, request):
        serializer = CoordinateForecastQuerySerializer(data=request.query_params)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        latitude = serializer.validated_data['latitude']
        longitude = serializer.validated_data['longitude']
        target_time = serializer.validated_data['timestamp'] or datetime.now(timezone.utc)

        try:
            forecast_payload = fetch_hourly_forecast(latitude, longitude)
            matched_weather = match_forecast_to_arrival(forecast_payload, target_time)
        except WeatherError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error fetching coordinate forecast.')
            return _error_response(
                'An unexpected error occurred while retrieving coordinate forecast.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'latitude': round(latitude, 6),
                'longitude': round(longitude, 6),
                'requested_time': target_time.isoformat(),
                'weather': matched_weather,
            },
            status=status.HTTP_200_OK,
        )


class RouteForecastView(APIView):
    """POST /api/weather/route-forecast/"""

    def post(self, request):
        serializer = RouteForecastRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data

        try:
            forecast_data = generate_route_forecast_window(
                route_id=data['route_id'],
                checkpoints=data['checkpoints'],
                horizon_hours=data.get('horizon_hours', 48),
                reference_datetime=data.get('reference_datetime'),
                load_profile=data.get('load_profile'),
                selected_hour_offset=data.get('selected_hour_offset', 0),
                selected_timestamp=data.get('selected_timestamp'),
            )
        except (WeatherError, RiskEngineError) as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error generating 0-48h route forecast.')
            return _error_response(
                'An unexpected error occurred while retrieving route forecast data.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'message': '0-48 hour route forecast retrieved successfully.',
                **forecast_data,
            },
            status=status.HTTP_200_OK,
        )


class WeatherDataConfidenceView(APIView):
    """POST /api/weather/data-confidence/"""

    def post(self, request):
        serializer = WeatherConfidenceRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _first_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        data = serializer.validated_data
        try:
            confidence_report = assess_route_weather_confidence(
                route_id=data.get('route_id') or 'route_1',
                checkpoints=data['checkpoints'],
                reference_time=data.get('reference_datetime'),
                require_coordinates=True,
            )
        except WeatherError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error evaluating weather data confidence.')
            return _error_response(
                'An unexpected error occurred while evaluating weather data confidence.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'message': 'Weather data confidence evaluation completed.',
                **confidence_report,
            },
            status=status.HTTP_200_OK,
        )
