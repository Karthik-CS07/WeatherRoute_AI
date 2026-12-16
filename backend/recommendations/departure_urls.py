from django.urls import path

from recommendations.views import EvaluateDepartureAdvisorView

urlpatterns = [
    path(
        'evaluate/',
        EvaluateDepartureAdvisorView.as_view(),
        name='departure-advisor-evaluate',
    ),
]
