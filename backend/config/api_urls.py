from django.urls import include, path

from config.views import database_health_check, health_check

urlpatterns = [
    path('health/', health_check, name='health-check'),
    path('health/db/', database_health_check, name='database-health-check'),
    path('auth/', include('accounts.urls')),
    path('history/', include('history.urls')),
    path('workspace/', include('workspace.urls')),
    path('routing/', include('routing.urls')),
    path('weather/', include('weather.urls')),
    path('risk/', include('risk_engine.urls')),
    path('recommendations/', include('recommendations.urls')),
    path('departure-advisor/', include('recommendations.departure_urls')),
    path('simulations/', include('simulations.urls')),
]
