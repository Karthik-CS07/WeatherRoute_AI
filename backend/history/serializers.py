"""DRF serializers for user history records."""

from rest_framework import serializers

from history.models import RecommendationHistory, RouteHistory, SimulationHistory


class RouteHistorySerializer(serializers.ModelSerializer):
    """Serializes RouteHistory records cleanly for list/detail endpoints."""

    class Meta:
        model = RouteHistory
        fields = [
            'id',
            'origin',
            'destination',
            'departure_datetime',
            'load_profile',
            'selected_route_id',
            'selected_route_name',
            'distance_miles',
            'duration_minutes',
            'route_summary',
            'assessment_summary',
            'weather_risk_summary',
            'weather_confidence_summary',
            'created_at',
        ]
        read_only_fields = fields


class RecommendationHistorySerializer(serializers.ModelSerializer):
    """Serializes RecommendationHistory records cleanly."""

    route_history_id = serializers.IntegerField(source='route_history.id', read_only=True)

    class Meta:
        model = RecommendationHistory
        fields = [
            'id',
            'route_history_id',
            'origin',
            'destination',
            'departure_datetime',
            'load_profile',
            'recommended_route_id',
            'recommended_route_name',
            'recommendation_status',
            'average_risk_score',
            'exposure_summary',
            'explanation',
            'created_at',
        ]
        read_only_fields = fields


class SimulationHistorySerializer(serializers.ModelSerializer):
    """Serializes SimulationHistory records cleanly."""

    route_history_id = serializers.IntegerField(source='route_history.id', read_only=True)

    class Meta:
        model = SimulationHistory
        fields = [
            'id',
            'route_history_id',
            'origin',
            'destination',
            'simulation_name',
            'simulation_type',
            'weather_overrides',
            'load_profile',
            'departure_delay_hours',
            'baseline_summary',
            'simulated_summary',
            'comparison_outcome',
            'created_at',
        ]
        read_only_fields = fields
