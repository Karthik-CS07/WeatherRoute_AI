from django.urls import path

from recommendations.views import EvaluateRecommendationsView

urlpatterns = [
    path(
        'evaluate/',
        EvaluateRecommendationsView.as_view(),
        name='recommendations-evaluate',
    ),
]
