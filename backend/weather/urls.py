from django.urls import path

from weather.views import CoordinateForecastView, RouteCheckpointsWeatherView

urlpatterns = [
    path(
        'route-checkpoints/',
        RouteCheckpointsWeatherView.as_view(),
        name='weather-route-checkpoints',
    ),
    path(
        'forecast/',
        CoordinateForecastView.as_view(),
        name='weather-coordinate-forecast',
    ),
]
