"""Route checkpoint generation and proportional arrival-time calculation."""

import math
from datetime import datetime, timedelta, timezone

from weather.exceptions import InvalidDepartureTimeError, InvalidRouteGeometryError

EARTH_RADIUS_MILES = 3958.7613


def haversine_miles(lon1, lat1, lon2, lat2):
    """Calculate great-circle distance in miles between two [lon, lat] coordinates."""
    lat1_rad, lon1_rad = math.radians(lat1), math.radians(lon1)
    lat2_rad, lon2_rad = math.radians(lat2), math.radians(lon2)

    dlat = lat2_rad - lat1_rad
    dlon = lon2_rad - lon1_rad

    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(dlon / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_MILES * c


def select_checkpoint_spacing(total_distance_miles):
    """Select 10, 25, or 50-mile checkpoint spacing based on total route length."""
    if total_distance_miles <= 50.0:
        return 10
    if total_distance_miles <= 250.0:
        return 25
    return 50


def validate_linestring_coordinates(geometry):
    """Validate GeoJSON LineString geometry and return sanitized [[lon, lat], ...] coordinates."""
    if not isinstance(geometry, dict) or geometry.get('type') != 'LineString':
        raise InvalidRouteGeometryError('geometry must be a GeoJSON object with type "LineString".')

    raw_coords = geometry.get('coordinates')
    if not isinstance(raw_coords, list) or len(raw_coords) < 2:
        raise InvalidRouteGeometryError(
            'geometry.coordinates must contain at least two [longitude, latitude] pairs.'
        )

    sanitized = []
    for point in raw_coords:
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            raise InvalidRouteGeometryError(
                'Each coordinate in geometry.coordinates must be [longitude, latitude].'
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
            raise InvalidRouteGeometryError(
                'geometry.coordinates contains invalid or out-of-range longitude/latitude values.'
            )
        sanitized.append([float(lon), float(lat)])

    return sanitized


def calculate_checkpoint_arrival_time(
    departure_datetime,
    total_duration_seconds,
    distance_from_origin_miles,
    total_distance_miles,
):
    """
    Calculate proportional checkpoint ETA using UTC arithmetic while preserving user timezone.
    """
    if not isinstance(departure_datetime, datetime) or departure_datetime.tzinfo is None:
        raise InvalidDepartureTimeError(
            'departure_datetime must be a valid timezone-aware datetime.'
        )

    if (
        isinstance(total_duration_seconds, bool)
        or not isinstance(total_duration_seconds, (int, float))
        or total_duration_seconds <= 0
    ):
        raise InvalidRouteGeometryError('duration_seconds must be a positive number.')

    if (
        isinstance(total_distance_miles, bool)
        or not isinstance(total_distance_miles, (int, float))
        or total_distance_miles <= 0
    ):
        raise InvalidRouteGeometryError('distance_miles must be a positive number.')

    fraction = min(max(float(distance_from_origin_miles) / float(total_distance_miles), 0.0), 1.0)
    elapsed_seconds = float(total_duration_seconds) * fraction

    user_tz = departure_datetime.tzinfo
    arrival_utc = departure_datetime.astimezone(timezone.utc) + timedelta(
        seconds=elapsed_seconds
    )
    return arrival_utc.astimezone(user_tz)


def _interpolate_along_polyline(coords, cumulative_miles, target_geom_mile):
    if target_geom_mile <= 0.0:
        return coords[0][0], coords[0][1]
    if target_geom_mile >= cumulative_miles[-1]:
        return coords[-1][0], coords[-1][1]

    for idx in range(len(cumulative_miles) - 1):
        start_dist = cumulative_miles[idx]
        end_dist = cumulative_miles[idx + 1]
        if start_dist <= target_geom_mile <= end_dist:
            segment_len = end_dist - start_dist
            if segment_len <= 0.0:
                return coords[idx][0], coords[idx][1]
            ratio = (target_geom_mile - start_dist) / segment_len
            lon = coords[idx][0] + ratio * (coords[idx + 1][0] - coords[idx][0])
            lat = coords[idx][1] + ratio * (coords[idx + 1][1] - coords[idx][1])
            return lon, lat

    return coords[-1][0], coords[-1][1]


def generate_route_checkpoints(
    route_id,
    geometry,
    distance_miles,
    duration_seconds,
    departure_datetime,
):
    """
    Generate ordered, deduplicated weather checkpoints along a route's LineString geometry.
    """
    if not isinstance(route_id, str) or not route_id.strip():
        raise InvalidRouteGeometryError('route_id must be a non-empty string.')

    if (
        isinstance(distance_miles, bool)
        or not isinstance(distance_miles, (int, float))
        or not math.isfinite(distance_miles)
        or float(distance_miles) <= 0
    ):
        raise InvalidRouteGeometryError('distance_miles must be a positive number.')

    if (
        isinstance(duration_seconds, bool)
        or not isinstance(duration_seconds, (int, float))
        or not math.isfinite(duration_seconds)
        or float(duration_seconds) <= 0
    ):
        raise InvalidRouteGeometryError('duration_seconds must be a positive number.')

    if not isinstance(departure_datetime, datetime) or departure_datetime.tzinfo is None:
        raise InvalidDepartureTimeError()

    coords = validate_linestring_coordinates(geometry)

    cumulative_geom_miles = [0.0]
    for idx in range(1, len(coords)):
        seg = haversine_miles(
            coords[idx - 1][0],
            coords[idx - 1][1],
            coords[idx][0],
            coords[idx][1],
        )
        cumulative_geom_miles.append(cumulative_geom_miles[-1] + seg)

    geom_total_miles = cumulative_geom_miles[-1]
    if geom_total_miles <= 0.0:
        raise InvalidRouteGeometryError(
            'Route geometry coordinates span zero distance; cannot generate checkpoints.'
        )

    total_miles = float(distance_miles)
    spacing = select_checkpoint_spacing(total_miles)

    target_distances = [0.0]
    current = float(spacing)
    while current < total_miles:
        # Skip intermediate target too close to the destination to prevent near-duplicates.
        if (total_miles - current) >= (spacing * 0.25):
            target_distances.append(current)
        current += spacing
    target_distances.append(total_miles)

    checkpoints = []
    seen_keys = set()

    for target_dist in target_distances:
        geom_target = (target_dist / total_miles) * geom_total_miles
        lon, lat = _interpolate_along_polyline(coords, cumulative_geom_miles, geom_target)

        rounded_lat = round(lat, 6)
        rounded_lon = round(lon, 6)
        rounded_dist = round(target_dist, 2)

        dedup_key = (rounded_lat, rounded_lon, rounded_dist)
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        order = len(checkpoints) + 1
        arrival_dt = calculate_checkpoint_arrival_time(
            departure_datetime=departure_datetime,
            total_duration_seconds=float(duration_seconds),
            distance_from_origin_miles=target_dist,
            total_distance_miles=total_miles,
        )

        checkpoints.append(
            {
                'checkpoint_id': f'checkpoint_{order}',
                'route_id': route_id.strip(),
                'checkpoint_order': order,
                'latitude': rounded_lat,
                'longitude': rounded_lon,
                'distance_from_origin_miles': rounded_dist,
                'estimated_arrival_time': arrival_dt.isoformat(),
                '_arrival_dt': arrival_dt,
            }
        )

    return {
        'spacing_miles': spacing,
        'checkpoints': checkpoints,
    }
