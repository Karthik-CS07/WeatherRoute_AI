"""Django admin registrations for user history models."""

from django.contrib import admin

from history.models import RecommendationHistory, RouteHistory, SimulationHistory


@admin.register(RouteHistory)
class RouteHistoryAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'origin',
        'destination',
        'load_profile',
        'distance_miles',
        'created_at',
    )
    list_filter = ('load_profile', 'created_at')
    search_fields = ('user__username', 'origin', 'destination')


@admin.register(RecommendationHistory)
class RecommendationHistoryAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'recommendation_status',
        'recommended_route_id',
        'average_risk_score',
        'created_at',
    )
    list_filter = ('recommendation_status', 'load_profile', 'created_at')
    search_fields = ('user__username', 'origin', 'destination', 'recommended_route_id')


@admin.register(SimulationHistory)
class SimulationHistoryAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'user',
        'simulation_name',
        'simulation_type',
        'load_profile',
        'departure_delay_hours',
        'created_at',
    )
    list_filter = ('simulation_type', 'load_profile', 'created_at')
    search_fields = ('user__username', 'simulation_name', 'origin', 'destination')
