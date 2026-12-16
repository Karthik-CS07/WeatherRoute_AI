"""Serializers for validating route recommendation and departure advisor requests."""

from rest_framework import serializers

from weather.serializers import parse_iso_datetime


class EvaluateRecommendationsRequestSerializer(serializers.Serializer):
    """Validates POST /api/recommendations/evaluate/ payloads."""

    load_profile = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default='STANDARD_TRUCK',
    )
    routes = serializers.ListField(
        child=serializers.DictField(),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'routes list is required.',
            'empty': 'At least one route is required for recommendation evaluation.',
        },
    )


class EvaluateDepartureAdvisorRequestSerializer(serializers.Serializer):
    """Validates POST /api/departure-advisor/evaluate/ payloads."""

    routes = serializers.ListField(
        child=serializers.DictField(),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'routes list is required.',
            'empty': 'At least one route is required to evaluate departure scenarios.',
        },
    )
    checkpoints_by_route = serializers.DictField(
        required=False,
        allow_null=True,
        default=None,
    )
    departure_datetime = serializers.CharField(
        required=True,
        allow_blank=False,
        error_messages={
            'required': 'departure_datetime is required for departure advisor scenarios.',
            'blank': 'departure_datetime cannot be empty.',
        },
    )
    load_profile = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default='STANDARD_TRUCK',
    )
    scenario_offsets = serializers.ListField(
        child=serializers.IntegerField(min_value=0),
        required=False,
        allow_null=True,
        allow_empty=False,
        default=None,
    )

    def validate_departure_datetime(self, value):
        return parse_iso_datetime(value, field_name='departure_datetime')
