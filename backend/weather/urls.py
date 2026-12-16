from django.urls import path

from weather.views import (
    CoordinateForecastView,
    RouteCheckpointsWeatherView,
    RouteForecastView,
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
        'forecast/',
        CoordinateForecastView.as_view(),
        name='weather-coordinate-forecast',
    ),
]
