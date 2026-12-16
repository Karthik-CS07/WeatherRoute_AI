"""Serializers for validating route and checkpoint risk assessment payloads."""

from rest_framework import serializers


class BaseLoadProfileMixin(serializers.Serializer):
    """Shared optional vehicle and load profile fields."""

    load_profile = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    vehicle_type = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        max_length=100,
        default=None,
    )
    cargo_type = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        max_length=100,
        default=None,
    )
    load_weight_lbs = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=0.0,
        default=None,
    )
    high_profile_cargo = serializers.BooleanField(required=False, default=False)


class AssessRouteRiskRequestSerializer(BaseLoadProfileMixin):
    """Validates POST /api/risk/assess-route/ requests."""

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


class AssessCheckpointRiskRequestSerializer(BaseLoadProfileMixin):
    """Validates POST /api/risk/assess-checkpoint/ requests."""

    checkpoint_id = serializers.CharField(
        required=False,
        allow_null=True,
        allow_blank=True,
        default='checkpoint_1',
    )
    weather = serializers.DictField(
        required=True,
        allow_null=True,
        error_messages={'required': 'weather object is required.'},
    )


class HotspotsRequestSerializer(BaseLoadProfileMixin):
    """Validates POST /api/risk/hotspots/ requests."""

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
    max_grouping_gap_miles = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=1.0,
        max_value=500.0,
        default=None,
    )
