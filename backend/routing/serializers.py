"""Serializers for validating routing API requests."""

from datetime import datetime, timezone

from rest_framework import serializers

MAX_LOCATION_LENGTH = 256


class GeocodeQuerySerializer(serializers.Serializer):
    """Validates query parameters for GET /api/routing/geocode/."""

    query = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=MAX_LOCATION_LENGTH,
        trim_whitespace=True,
        error_messages={
            'required': 'A location query parameter is required.',
            'blank': 'Location query cannot be empty.',
            'max_length': f'Location query cannot exceed {MAX_LOCATION_LENGTH} characters.',
        },
    )


class RouteGenerationRequestSerializer(serializers.Serializer):
    """Validates request payloads for POST /api/routing/routes/."""

    origin = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=MAX_LOCATION_LENGTH,
        trim_whitespace=True,
        error_messages={
            'required': 'Origin location is required.',
            'blank': 'Origin location cannot be empty.',
            'max_length': f'Origin location cannot exceed {MAX_LOCATION_LENGTH} characters.',
        },
    )
    destination = serializers.CharField(
        required=True,
        allow_blank=False,
        max_length=MAX_LOCATION_LENGTH,
        trim_whitespace=True,
        error_messages={
            'required': 'Destination location is required.',
            'blank': 'Destination location cannot be empty.',
            'max_length': f'Destination location cannot exceed {MAX_LOCATION_LENGTH} characters.',
        },
    )
    departure_datetime = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )

    def validate_departure_datetime(self, value):
        if value is None:
            return None

        cleaned = value.strip()
        if not cleaned:
            return None

        if 'T' not in cleaned and ' ' not in cleaned and ':' not in cleaned:
            raise serializers.ValidationError(
                'departure_datetime must include both date and time in ISO 8601 format.'
            )

        try:
            parsed = datetime.fromisoformat(cleaned)
        except ValueError as exc:
            raise serializers.ValidationError(
                'Invalid departure_datetime. Use ISO 8601 format (e.g. 2026-12-17T08:00:00-06:00).'
            ) from exc

        if parsed.tzinfo is None:
            # Normalize naive datetimes to UTC so downstream ETA math is always timezone-aware.
            parsed = parsed.replace(tzinfo=timezone.utc)

        return parsed

    def validate(self, attrs):
        origin = attrs.get('origin', '').strip()
        destination = attrs.get('destination', '').strip()

        if origin and destination and origin.lower() == destination.lower():
            raise serializers.ValidationError(
                {'destination': ['Origin and destination must be different locations.']}
            )

        return attrs
