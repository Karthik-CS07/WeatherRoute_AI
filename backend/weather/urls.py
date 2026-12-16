from django.urls import path

from weather.views import (
    CoordinateForecastView,
    RouteCheckpointsWeatherView,
    RouteForecastView,
    WeatherDataConfidenceView,
)

urlpatterns = [
    path(
        'route-checkpoints/',
        RouteCheckpointsWeatherView.as_view(),
        name='weather-route-checkpoints',
    ),
    path(
        'route-forecast/',
        RouteForecastView.as_view(),
        name='weather-route-forecast',
    ),
    path(
        'data-confidence/',
        WeatherDataConfidenceView.as_view(),
        name='weather-data-confidence',
    ),
    path(
        'forecast/',
        CoordinateForecastView.as_view(),
        name='weather-coordinate-forecast',
    ),
]
