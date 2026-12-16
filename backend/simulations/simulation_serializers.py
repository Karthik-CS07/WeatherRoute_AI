"""Serializers for validating POST /api/simulations/what-if/ payloads."""

from rest_framework import serializers


class WhatIfSimulationRequestSerializer(serializers.Serializer):
    """Validates What-If simulation inputs."""

    simulation_name = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=120,
        default='Custom What-If Simulation',
    )
    routes = serializers.ListField(
        child=serializers.DictField(),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'routes list is required to run a simulation.',
            'empty': 'At least one route is required to run a simulation.',
        },
    )
    selected_route_ids = serializers.ListField(
        child=serializers.CharField(allow_blank=False, trim_whitespace=True),
        required=False,
        allow_null=True,
        default=None,
    )
    baseline_assessments = serializers.DictField(
        required=False,
        allow_null=True,
        default=dict,
    )
    load_profile = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default=None,
    )
    departure_delay_hours = serializers.IntegerField(
        required=False,
        default=0,
    )
    weather_overrides = serializers.DictField(
        required=False,
        allow_null=True,
        default=dict,
    )
    affected_checkpoint_ids = serializers.ListField(
        child=serializers.CharField(allow_blank=False, trim_whitespace=True),
        required=False,
        allow_null=True,
        default=list,
    )
    apply_to_all_checkpoints = serializers.BooleanField(
        required=False,
        default=True,
    )
