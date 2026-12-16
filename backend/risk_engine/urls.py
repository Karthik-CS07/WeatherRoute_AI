from django.urls import path

from risk_engine.views import (
    AssessCheckpointRiskView,
    AssessRouteRiskView,
    HotspotsAnalysisView,
)

urlpatterns = [
    path('assess-route/', AssessRouteRiskView.as_view(), name='risk-assess-route'),
    path(
        'assess-checkpoint/',
        AssessCheckpointRiskView.as_view(),
        name='risk-assess-checkpoint',
    ),
    path('hotspots/', HotspotsAnalysisView.as_view(), name='risk-hotspots'),
]
