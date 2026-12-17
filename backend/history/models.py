"""PostgreSQL-compatible user history models with ownership relations and indexes."""

from django.conf import settings
from django.db import models


class RouteHistory(models.Model):
    """Persisted route planning & weather/risk evaluation snapshot for an authenticated user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='route_histories',
    )
    origin = models.CharField(max_length=255)
    destination = models.CharField(max_length=255)
    departure_datetime = models.DateTimeField(null=True, blank=True)
    load_profile = models.CharField(max_length=64, default='STANDARD_TRUCK')
    selected_route_id = models.CharField(max_length=64, blank=True, default='')
    selected_route_name = models.CharField(max_length=128, blank=True, default='')
    distance_miles = models.FloatField(null=True, blank=True)
    duration_minutes = models.FloatField(null=True, blank=True)
    route_summary = models.JSONField(default=dict)
    assessment_summary = models.JSONField(default=dict)
    weather_risk_summary = models.JSONField(default=dict)
    weather_confidence_summary = models.JSONField(default=dict)
    request_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='hist_route_user_created_idx'),
            models.Index(fields=['user', 'request_hash'], name='hist_route_user_hash_idx'),
        ]

    def __str__(self):
        return f'RouteHistory({self.user_id}: {self.origin} -> {self.destination})'


class RecommendationHistory(models.Model):
    """Persisted intelligent route recommendation result for an authenticated user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='recommendation_histories',
    )
    route_history = models.ForeignKey(
        RouteHistory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recommendations',
    )
    origin = models.CharField(max_length=255, blank=True, default='')
    destination = models.CharField(max_length=255, blank=True, default='')
    departure_datetime = models.DateTimeField(null=True, blank=True)
    load_profile = models.CharField(max_length=64, default='STANDARD_TRUCK')
    recommended_route_id = models.CharField(max_length=64, null=True, blank=True)
    recommended_route_name = models.CharField(max_length=128, blank=True, default='')
    recommendation_status = models.CharField(max_length=32)
    average_risk_score = models.FloatField(null=True, blank=True)
    exposure_summary = models.JSONField(default=dict)
    explanation = models.TextField(blank=True, default='')
    request_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='hist_rec_user_created_idx'),
            models.Index(fields=['user', 'request_hash'], name='hist_rec_user_hash_idx'),
        ]

    def __str__(self):
        return f'RecommendationHistory({self.user_id}: {self.recommendation_status})'


class SimulationHistory(models.Model):
    """Persisted What-If simulation baseline vs simulated comparison for an authenticated user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='simulation_histories',
    )
    route_history = models.ForeignKey(
        RouteHistory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='simulations',
    )
    origin = models.CharField(max_length=255, blank=True, default='')
    destination = models.CharField(max_length=255, blank=True, default='')
    simulation_name = models.CharField(max_length=150, default='Custom What-If Simulation')
    simulation_type = models.CharField(max_length=64, default='COMBINED')
    weather_overrides = models.JSONField(default=dict)
    load_profile = models.CharField(max_length=64, default='STANDARD_TRUCK')
    departure_delay_hours = models.IntegerField(default=0)
    baseline_summary = models.JSONField(default=dict)
    simulated_summary = models.JSONField(default=dict)
    comparison_outcome = models.JSONField(default=dict)
    request_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['user', '-created_at'], name='hist_sim_user_created_idx'),
            models.Index(fields=['user', 'request_hash'], name='hist_sim_user_hash_idx'),
        ]

    def __str__(self):
        return f'SimulationHistory({self.user_id}: {self.simulation_name})'
