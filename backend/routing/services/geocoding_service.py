"""Mapbox Geocoding API v6 service for resolving location text to coordinates."""

import math

from routing.exceptions import (
    InvalidLocationError,
    LocationNotFoundError,
    MalformedProviderResponseError,
)
from routing.services.mapbox_client import mapbox_get

MAPBOX_GEOCODING_V6_URL = 'https://api.mapbox.com/search/geocode/v6/forward'
MAX_QUERY_LENGTH = 256


def _is_valid_coordinate_pair(longitude, latitude):
    if isinstance(longitude, bool) or isinstance(latitude, bool):
        return False
    if not isinstance(longitude, (int, float)) or not isinstance(latitude, (int, float)):
        return False
    if not (math.isfinite(longitude) and math.isfinite(latitude)):
        return False
    return -180.0 <= longitude <= 180.0 and -90.0 <= latitude <= 90.0


def _extract_location_name(properties, fallback_query):
    full_address = properties.get('full_address')
    if isinstance(full_address, str) and full_address.strip():
        return full_address.strip()

    name = properties.get('name')
    place_formatted = properties.get('place_formatted')
    parts = [
        part.strip()
        for part in (name, place_formatted)
        if isinstance(part, str) and part.strip()
    ]
    if parts:
        return ', '.join(parts)

    return fallback_query


def _parse_feature(feature, fallback_query):
    if not isinstance(feature, dict):
        return None

    geometry = feature.get('geometry')
    properties = feature.get('properties')
    if not isinstance(geometry, dict) or not isinstance(properties, dict):
        return None

    coords = geometry.get('coordinates')
    if geometry.get('type') != 'Point' or not isinstance(coords, list) or len(coords) < 2:
        return None

    longitude, latitude = coords[0], coords[1]
    if not _is_valid_coordinate_pair(longitude, latitude):
        return None

    return {
        'location_name': _extract_location_name(properties, fallback_query),
        'latitude': round(float(latitude), 6),
        'longitude': round(float(longitude), 6),
        'feature_type': properties.get('feature_type') or 'unknown',
    }


def geocode_location(location_query):
    """
    Resolve a location string into validated geographic coordinates via Mapbox Geocoding v6.

    Returns the top-ranked match along with up to five candidate matches.
    """
    if not isinstance(location_query, str):
        raise InvalidLocationError('Location query must be a non-empty text string.')

    cleaned_query = location_query.strip()
    if not cleaned_query:
        raise InvalidLocationError('Location query cannot be empty.')

    if len(cleaned_query) > MAX_QUERY_LENGTH:
        raise InvalidLocationError(
            f'Location query must not exceed {MAX_QUERY_LENGTH} characters.'
        )

    if not any(ch.isalnum() for ch in cleaned_query):
        raise InvalidLocationError('Location query must contain alphanumeric characters.')

    payload = mapbox_get(
        MAPBOX_GEOCODING_V6_URL,
        params={'q': cleaned_query, 'limit': 5},
    )

    features = payload.get('features')
    if not isinstance(features, list):
        raise MalformedProviderResponseError(
            'Mapbox Geocoding response is missing a valid features list.'
        )

    if not features:
        raise LocationNotFoundError(f'No location found matching "{cleaned_query}".')

    candidates = []
    for feature in features:
        parsed = _parse_feature(feature, cleaned_query)
        if parsed is not None:
            candidates.append(parsed)

    if not candidates:
        raise MalformedProviderResponseError(
            'Mapbox Geocoding returned features with invalid coordinate geometry.'
        )

    primary = candidates[0]
    return {
        'query': cleaned_query,
        'location_name': primary['location_name'],
        'latitude': primary['latitude'],
        'longitude': primary['longitude'],
        'feature_type': primary['feature_type'],
        'match_count': len(candidates),
        'candidates': candidates,
    }
