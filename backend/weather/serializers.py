"""Serializers for validating weather and checkpoint API requests."""

from datetime import datetime, timezone

from rest_framework import serializers

from weather.exceptions import InvalidRouteGeometryError
from weather.services.weather_checkpoint_service import validate_linestring_coordinates


def parse_iso_datetime(value, field_name='departure_datetime'):
    """Parse an ISO 8601 datetime string into a timezone-aware datetime object."""
    if not isinstance(value, str) or not value.strip():
        raise serializers.ValidationError(f'{field_name} is required.')

    cleaned = value.strip()
    if 'T' not in cleaned and ' ' not in cleaned and ':' not in cleaned:
        raise serializers.ValidationError(
            f'{field_name} must include both date and time in ISO 8601 format.'
        )

    try:
        parsed = datetime.fromisoformat(cleaned)
    except ValueError as exc:
        raise serializers.ValidationError(
            f'Invalid {field_name}. Use ISO 8601 format (e.g. 2026-12-17T08:00:00-06:00).'
        ) from exc

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed


class RouteCheckpointsRequestSerializer(serializers.Serializer):
    """Validates POST /api/weather/route-checkpoints/ payloads."""

    route_id = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=64,
        error_messages={
            'required': 'route_id is required.',
            'blank': 'route_id cannot be empty.',
        },
    )
    geometry = serializers.DictField(
        required=True,
        error_messages={'required': 'Route GeoJSON geometry is required.'},
    )
    distance_miles = serializers.FloatField(
        required=True,
        min_value=0.01,
        error_messages={
            'required': 'distance_miles is required.',
            'min_value': 'distance_miles must be greater than 0.',
        },
    )
    duration_seconds = serializers.FloatField(
        required=True,
        min_value=1.0,
        error_messages={
            'required': 'duration_seconds is required.',
            'min_value': 'duration_seconds must be greater than 0.',
        },
    )
    departure_datetime = serializers.CharField(
        required=True,
        allow_blank=False,
        error_messages={
            'required': 'departure_datetime is required for ETA-matched weather forecasts.',
            'blank': 'departure_datetime cannot be empty.',
        },
    )

    def validate_geometry(self, value):
        try:
            validate_linestring_coordinates(value)
        except InvalidRouteGeometryError as exc:
            raise serializers.ValidationError(exc.message) from exc
        return value

    def validate_departure_datetime(self, value):
        return parse_iso_datetime(value, field_name='departure_datetime')


class CoordinateForecastQuerySerializer(serializers.Serializer):
    """Validates GET /api/weather/forecast/ query parameters."""

    latitude = serializers.FloatField(
        required=True,
        min_value=-90.0,
        max_value=90.0,
        error_messages={'required': 'latitude query parameter is required.'},
    )
    longitude = serializers.FloatField(
        required=True,
        min_value=-180.0,
        max_value=180.0,
        error_messages={'required': 'longitude query parameter is required.'},
    )
    timestamp = serializers.CharField(required=False, allow_blank=False, default=None)

    def validate_timestamp(self, value):
        if value is None:
            return None
        return parse_iso_datetime(value, field_name='timestamp')


class RouteForecastRequestSerializer(serializers.Serializer):
    """Validates POST /api/weather/route-forecast/ payloads."""

    route_id = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=64,
        error_messages={
            'required': 'route_id is required.',
            'blank': 'route_id cannot be empty.',
        },
    )
    checkpoints = serializers.ListField(
        child=serializers.DictField(),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'checkpoints list is required.',
            'empty': 'checkpoints must contain at least one checkpoint.',
        },
    )
    horizon_hours = serializers.IntegerField(
        required=False,
        min_value=1,
        max_value=48,
        default=48,
    )
    selected_hour_offset = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=48,
        default=0,
    )
    selected_timestamp = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    reference_datetime = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    load_profile = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )

    def validate_selected_timestamp(self, value):
        if value is None or not value.strip():
            return None
        return parse_iso_datetime(value, field_name='selected_timestamp')

    def validate_reference_datetime(self, value):
        if value is None or not value.strip():
            return None
        return parse_iso_datetime(value, field_name='reference_datetime')

    def validate(self, attrs):
        horizon = attrs.get('horizon_hours', 48)
        selected_offset = attrs.get('selected_hour_offset')
        if selected_offset is not None and selected_offset > horizon:
            raise serializers.ValidationError(
                {'selected_hour_offset': [f'selected_hour_offset cannot exceed horizon_hours ({horizon}).']}
            )
        return attrs


class WeatherConfidenceRequestSerializer(serializers.Serializer):
    """Validates POST /api/weather/data-confidence/ payloads."""

    route_id = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        max_length=64,
        default='route_1',
    )
    checkpoints = serializers.ListField(
        child=serializers.DictField(),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'checkpoints list is required.',
            'empty': 'checkpoints must contain at least one checkpoint.',
        },
    )
    reference_datetime = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )

    def validate_reference_datetime(self, value):
        if value is None or not value.strip():
            return None
        return parse_iso_datetime(value, field_name='reference_datetime')
