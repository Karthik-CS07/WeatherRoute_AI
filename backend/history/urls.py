"""URL routing for user-specific history endpoints."""

from django.urls import path

from history.views import (
    HistorySummaryView,
    RecommendationHistoryDetailView,
    RecommendationHistoryListView,
    RouteHistoryDetailView,
    RouteHistoryListView,
    SimulationHistoryDetailView,
    SimulationHistoryListView,
)

urlpatterns = [
    path('summary/', HistorySummaryView.as_view(), name='history-summary'),
    path('routes/', RouteHistoryListView.as_view(), name='history-routes-list'),
    path('routes/<int:pk>/', RouteHistoryDetailView.as_view(), name='history-routes-detail'),
    path(
        'recommendations/',
        RecommendationHistoryListView.as_view(),
        name='history-recommendations-list',
    ),
    path(
        'recommendations/<int:pk>/',
        RecommendationHistoryDetailView.as_view(),
        name='history-recommendations-detail',
    ),
    path(
        'simulations/',
        SimulationHistoryListView.as_view(),
        name='history-simulations-list',
    ),
    path(
        'simulations/<int:pk>/',
        SimulationHistoryDetailView.as_view(),
        name='history-simulations-detail',
    ),
]
