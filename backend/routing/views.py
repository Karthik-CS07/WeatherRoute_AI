"""REST API views for geocoding and alternative route generation."""

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from history.services.history_service import (
    build_compact_route_summary,
    save_route_history,
)
from routing.exceptions import RoutingError
from routing.serializers import (
    GeocodeQuerySerializer,
    RouteGenerationRequestSerializer,
)
from routing.services.directions_service import fetch_driving_routes
from routing.services.geocoding_service import geocode_location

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


def _format_serializer_error(errors):
    if isinstance(errors, list) and errors:
        return str(errors[0])
    if not isinstance(errors, dict):
        return 'Invalid request parameters.'
    for field, messages in errors.items():
        if isinstance(messages, list) and messages:
            first_msg = str(messages[0])
            return first_msg if field == 'non_field_errors' else f'{first_msg}'
        if isinstance(messages, dict):
            nested = _format_serializer_error(messages)
            if nested:
                return nested
    return 'Invalid request parameters.'


class GeocodeView(APIView):
    """GET /api/routing/geocode/?query=<location>"""

    def get(self, request):
        serializer = GeocodeQuerySerializer(data=request.query_params)
        if not serializer.is_valid():
            return _error_response(
                _format_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        query = serializer.validated_data['query']

        try:
            location = geocode_location(query)
        except RoutingError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error during geocoding request.')
            return _error_response(
                'An unexpected error occurred while geocoding the location.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        return Response(
            {
                'status': 'success',
                'message': 'Location geocoded successfully',
                'location': {
                    'query': location['query'],
                    'location_name': location['location_name'],
                    'latitude': location['latitude'],
                    'longitude': location['longitude'],
                    'feature_type': location['feature_type'],
                },
                'match_count': location['match_count'],
                'candidates': location['candidates'],
            },
            status=status.HTTP_200_OK,
        )


class GenerateRoutesView(APIView):
    """POST /api/routing/routes/"""

    def post(self, request):
        serializer = RouteGenerationRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return _error_response(
                _format_serializer_error(serializer.errors),
                status.HTTP_400_BAD_REQUEST,
                error_code='validation_error',
                details=serializer.errors,
            )

        origin_query = serializer.validated_data['origin']
        destination_query = serializer.validated_data['destination']
        departure_datetime = serializer.validated_data['departure_datetime']

        try:
            origin_location = geocode_location(origin_query)
            destination_location = geocode_location(destination_query)

            directions_result = fetch_driving_routes(
                origin_coords={
                    'latitude': origin_location['latitude'],
                    'longitude': origin_location['longitude'],
                },
                destination_coords={
                    'latitude': destination_location['latitude'],
                    'longitude': destination_location['longitude'],
                },
                departure_datetime=departure_datetime,
            )
        except RoutingError as exc:
            return _error_response(
                exc.message,
                exc.status_code,
                error_code=exc.error_code,
                details=exc.details,
            )
        except Exception:
            logger.exception('Unexpected error during route generation request.')
            return _error_response(
                'An unexpected error occurred while generating routes.',
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                error_code='internal_error',
            )

        routes = directions_result['routes']
        metadata = directions_result['metadata']
        route_count = len(routes)

        message = (
            'Routes generated successfully'
            if route_count == 3
            else f'Generated {route_count} genuine route{"s" if route_count != 1 else ""} from Mapbox'
        )

        primary = routes[0] if routes else {}
        history_meta = {}
        if request.user.is_authenticated:
            try:
                saved_route = save_route_history(
                    user=request.user,
                    origin=origin_location['location_name'],
                    destination=destination_location['location_name'],
                    departure_datetime=departure_datetime,
                    selected_route_id=primary.get('route_id') or '',
                    selected_route_name=primary.get('route_name') or '',
                    distance_miles=primary.get('distance_miles'),
                    duration_minutes=primary.get('duration_minutes'),
                    route_summary=build_compact_route_summary(routes),
                )
                if saved_route:
                    history_meta['route_history_id'] = saved_route.id
            except Exception:
                logger.exception('Failed to save route history for authenticated user.')

        return Response(
            {
                'status': 'success',
                'message': message,
                'route_count': route_count,
                'origin': {
                    'query': origin_location['query'],
                    'location_name': origin_location['location_name'],
                    'latitude': origin_location['latitude'],
                    'longitude': origin_location['longitude'],
                },
                'destination': {
                    'query': destination_location['query'],
                    'location_name': destination_location['location_name'],
                    'latitude': destination_location['latitude'],
                    'longitude': destination_location['longitude'],
                },
                'departure_datetime': departure_datetime.isoformat()
                if departure_datetime is not None
                else None,
                'metadata': metadata,
                'routes': routes,
                **history_meta,
            },
            status=status.HTTP_200_OK,
        )
