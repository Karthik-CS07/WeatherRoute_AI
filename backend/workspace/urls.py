from django.urls import path

from workspace.views import ActiveWorkspaceView

urlpatterns = [
    path('', ActiveWorkspaceView.as_view(), name='active-workspace'),
]
