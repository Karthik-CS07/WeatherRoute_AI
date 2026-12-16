from django.urls import path

from simulations.views import WhatIfSimulationView

urlpatterns = [
    path('what-if/', WhatIfSimulationView.as_view(), name='simulations-what-if'),
]
