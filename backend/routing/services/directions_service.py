"""Mapbox Directions API v5 service for generating up to three driving routes."""

import math
from datetime import datetime, timedelta, timezone

from routing.exceptions import (
    InvalidLocationError,
    MalformedProviderResponseError,
    NoRouteAvailableError,
    RoutingError,
)
from routing.services.mapbox_client import mapbox_get

MAPBOX_DIRECTIONS_V5_URL = 'https://api.mapbox.com/directions/v5/mapbox/driving'
MAX_ALTERNATIVE_ROUTES = 3
METERS_PER_MILE = 1609.344


def meters_to_miles(distance_meters):
    """Convert meters to miles rounded to 2 decimal places."""
    return round(float(distance_meters) / METERS_PER_MILE, 2)


def seconds_to_minutes(duration_seconds):
    """Convert seconds to minutes rounded to 2 decimal places."""
    return round(float(duration_seconds) / 60.0, 2)


def validate_coordinates(coords, label='Location'):
    """Validate a coordinate dictionary containing latitude and longitude."""
    if not isinstance(coords, dict):
        raise InvalidLocationError(f'{label} coordinates must be provided as an object.')

    lat = coords.get('latitude')
    lon = coords.get('longitude')

    if isinstance(lat, bool) or isinstance(lon, bool):
        raise InvalidLocationError(f'{label} coordinates must be numeric.')

    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        raise InvalidLocationError(f'{label} must include numeric latitude and longitude.')

    if not (math.isfinite(lat) and math.isfinite(lon)):
        raise InvalidLocationError(f'{label} coordinates must be finite numbers.')

    if not (-90.0 <= float(lat) <= 90.0) or not (-180.0 <= float(lon) <= 180.0):
        raise InvalidLocationError(
            f'{label} coordinates are out of range (lat: -90..90, lon: -180..180).'
        )

    return {'latitude': round(float(lat), 6), 'longitude': round(float(lon), 6)}


def calculate_eta(departure_datetime, duration_seconds):
    """
    Calculate preliminary ISO 8601 estimated arrival time from an aware departure datetime.

    Performs addition in UTC and converts back to the user's intended timezone.
    Returns None when departure_datetime is not provided.
    """
    if departure_datetime is None:
        return None

    if not isinstance(departure_datetime, datetime) or departure_datetime.tzinfo is None:
        raise InvalidLocationError(
            'departure_datetime must be a timezone-aware datetime when calculating ETA.'
        )

    user_tz = departure_datetime.tzinfo
    arrival_utc = departure_datetime.astimezone(timezone.utc) + timedelta(
        seconds=float(duration_seconds)
    )
    return arrival_utc.astimezone(user_tz).isoformat()


def _validate_linestring_geometry(geometry):
    if not isinstance(geometry, dict) or geometry.get('type') != 'LineString':
        raise MalformedProviderResponseError(
            'Route geometry from Mapbox is not a valid GeoJSON LineString.'
        )

    raw_coords = geometry.get('coordinates')
    if not isinstance(raw_coords, list) or len(raw_coords) < 2:
        raise MalformedProviderResponseError(
            'Route LineString geometry must contain at least two coordinate pairs.'
        )

    validated_coords = []
    for point in raw_coords:
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            raise MalformedProviderResponseError(
                'Route LineString contains an invalid coordinate point.'
            )
        lon, lat = point[0], point[1]
        if (
            isinstance(lon, bool)
            or isinstance(lat, bool)
            or not isinstance(lon, (int, float))
            or not isinstance(lat, (int, float))
            or not (math.isfinite(lon) and math.isfinite(lat))
            or not (-180.0 <= float(lon) <= 180.0)
            or not (-90.0 <= float(lat) <= 90.0)
        ):
            raise MalformedProviderResponseError(
                'Route LineString contains out-of-range coordinates.'
            )
        validated_coords.append([float(lon), float(lat)])

    return {
        'type': 'LineString',
        'coordinates': validated_coords,
    }


def _build_limitation_notice(route_count):
    if route_count == 1:
        return (
            'Mapbox returned only 1 driving route for this corridor; '
            'no genuine alternative routes were available.'
        )
    if route_count == 2:
        return (
            'Mapbox returned 2 driving routes for this corridor (1 primary and 1 alternative); '
            'fewer than 3 alternatives were available.'
        )
    return None


def fetch_driving_routes(origin_coords, destination_coords, departure_datetime=None):
    """
    Request up to three genuine driving routes from Mapbox Directions API v5.

    Never fabricates or duplicates routes when fewer than three alternatives exist.
    """
    origin = validate_coordinates(origin_coords, label='Origin')
    destination = validate_coordinates(destination_coords, label='Destination')

    if math.isclose(origin['latitude'], destination['latitude'], abs_tol=1e-5) and math.isclose(
        origin['longitude'], destination['longitude'], abs_tol=1e-5
    ):
        raise InvalidLocationError(
            'Origin and destination must not resolve to the same location.'
        )

    coordinates_path = (
        f"{origin['longitude']},{origin['latitude']};"
        f"{destination['longitude']},{destination['latitude']}"
    )
    url = f'{MAPBOX_DIRECTIONS_V5_URL}/{coordinates_path}'

    payload = mapbox_get(
        url,
        params={
            'alternatives': 'true',
            'geometries': 'geojson',
            'overview': 'full',
        },
    )

    code = payload.get('code')
    if code in ('NoRoute', 'NoSegment'):
        raise NoRouteAvailableError(
            'No drivable route was found between the specified origin and destination.'
        )
    if code == 'InvalidInput':
        raise InvalidLocationError(
            payload.get('message') or 'Invalid routing coordinates supplied to Mapbox.'
        )
    if code != 'Ok':
        raise RoutingError(
            payload.get('message') or 'Mapbox Directions API could not compute routes.',
            status_code=502,
            error_code='directions_provider_error',
        )

    raw_routes = payload.get('routes')
    if not isinstance(raw_routes, list):
        raise MalformedProviderResponseError(
            'Mapbox Directions response is missing a valid routes list.'
        )

    if not raw_routes:
        raise NoRouteAvailableError()

    genuine_routes = raw_routes[:MAX_ALTERNATIVE_ROUTES]
    processed_routes = []

    for index, raw_route in enumerate(genuine_routes, start=1):
        if not isinstance(raw_route, dict):
            raise MalformedProviderResponseError('Mapbox route entry is malformed.')

        distance = raw_route.get('distance')
        duration = raw_route.get('duration')
        if (
            isinstance(distance, bool)
            or isinstance(duration, bool)
            or not isinstance(distance, (int, float))
            or not isinstance(duration, (int, float))
            or distance < 0
            or duration < 0
        ):
            raise MalformedProviderResponseError(
                'Mapbox route entry is missing valid distance or duration values.'
            )

        geometry = _validate_linestring_geometry(raw_route.get('geometry'))
        distance_meters = round(float(distance), 2)
        duration_seconds = round(float(duration), 2)

        processed_routes.append(
            {
                'route_id': f'route_{index}',
                'route_name': f'Route {chr(64 + index)}',
                'distance_meters': distance_meters,
                'distance_miles': meters_to_miles(distance_meters),
                'duration_seconds': duration_seconds,
                'duration_minutes': seconds_to_minutes(duration_seconds),
                'estimated_arrival_time': calculate_eta(departure_datetime, duration_seconds),
                'geometry': geometry,
                'origin_coordinates': dict(origin),
                'destination_coordinates': dict(destination),
            }
        )

    route_count = len(processed_routes)
    limitation_notice = _build_limitation_notice(route_count)

    return {
        'routes': processed_routes,
        'metadata': {
            'provider': 'mapbox',
            'profile': 'driving',
            'alternatives_requested': True,
            'max_routes_allowed': MAX_ALTERNATIVE_ROUTES,
            'available_routes': route_count,
            'has_fewer_than_three_routes': route_count < MAX_ALTERNATIVE_ROUTES,
            'limitation_notice': limitation_notice,
        },
    }
