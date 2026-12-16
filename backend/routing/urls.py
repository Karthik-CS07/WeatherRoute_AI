from django.urls import path

from routing.views import GenerateRoutesView, GeocodeView

urlpatterns = [
    path('geocode/', GeocodeView.as_view(), name='routing-geocode'),
    path('routes/', GenerateRoutesView.as_view(), name='routing-routes'),
]
