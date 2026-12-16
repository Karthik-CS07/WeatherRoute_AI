"""Serializers for validating route recommendation evaluation requests."""

from rest_framework import serializers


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
