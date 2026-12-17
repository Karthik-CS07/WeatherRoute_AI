"""Authenticated, user-isolated history REST API views with pagination."""

from django.db import transaction
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from history.models import RecommendationHistory, RouteHistory, SimulationHistory
from history.serializers import (
    RecommendationHistorySerializer,
    RouteHistorySerializer,
    SimulationHistorySerializer,
)


class HistoryPagination(PageNumberPagination):
    """Consistent pagination across route, recommendation, and simulation history."""

    page_size = 10
    page_size_query_param = 'page_size'
    max_page_size = 50

    def get_paginated_response(self, data):
        return Response(
            {
                'status': 'success',
                'count': self.page.paginator.count,
                'page': self.page.number,
                'page_size': self.get_page_size(self.request),
                'total_pages': self.page.paginator.num_pages,
                'next': self.get_next_link(),
                'previous': self.get_previous_link(),
                'results': data,
            },
            status=status.HTTP_200_OK,
        )


def _not_found_response():
    return Response(
        {
            'status': 'error',
            'error_code': 'not_found',
            'message': 'History record not found.',
        },
        status=status.HTTP_404_NOT_FOUND,
    )


def _list_paginated(view_request, queryset, serializer_cls):
    paginator = HistoryPagination()
    page = paginator.paginate_queryset(queryset, view_request)
    serializer = serializer_cls(page, many=True)
    return paginator.get_paginated_response(serializer.data)


class HistorySummaryView(APIView):
    """GET /api/history/summary/ — Counts and latest records for the signed-in user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        routes_qs = RouteHistory.objects.filter(user=request.user)
        recs_qs = RecommendationHistory.objects.filter(user=request.user)
        sims_qs = SimulationHistory.objects.filter(user=request.user)

        latest_route = routes_qs.first()
        latest_rec = recs_qs.first()
        latest_sim = sims_qs.first()

        return Response(
            {
                'status': 'success',
                'counts': {
                    'routes': routes_qs.count(),
                    'recommendations': recs_qs.count(),
                    'simulations': sims_qs.count(),
                },
                'latest': {
                    'route': RouteHistorySerializer(latest_route).data if latest_route else None,
                    'recommendation': (
                        RecommendationHistorySerializer(latest_rec).data if latest_rec else None
                    ),
                    'simulation': (
                        SimulationHistorySerializer(latest_sim).data if latest_sim else None
                    ),
                },
            },
            status=status.HTTP_200_OK,
        )


class RouteHistoryListView(APIView):
    """GET /api/history/routes/"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = RouteHistory.objects.filter(user=request.user)
        return _list_paginated(request, queryset, RouteHistorySerializer)


class RouteHistoryDetailView(APIView):
    """GET / DELETE /api/history/routes/{id}/"""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        record = RouteHistory.objects.filter(id=pk, user=request.user).first()
        if not record:
            return _not_found_response()
        return Response(
            {
                'status': 'success',
                'record': RouteHistorySerializer(record).data,
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request, pk):
        with transaction.atomic():
            record = RouteHistory.objects.filter(id=pk, user=request.user).first()
            if not record:
                return _not_found_response()
            record.delete()
        return Response(
            {
                'status': 'success',
                'message': 'Route history record deleted.',
                'deleted_id': pk,
            },
            status=status.HTTP_200_OK,
        )


class RecommendationHistoryListView(APIView):
    """GET /api/history/recommendations/"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = RecommendationHistory.objects.filter(user=request.user).select_related(
            'route_history'
        )
        return _list_paginated(request, queryset, RecommendationHistorySerializer)


class RecommendationHistoryDetailView(APIView):
    """DELETE /api/history/recommendations/{id}/"""

    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        with transaction.atomic():
            record = RecommendationHistory.objects.filter(id=pk, user=request.user).first()
            if not record:
                return _not_found_response()
            record.delete()
        return Response(
            {
                'status': 'success',
                'message': 'Recommendation history record deleted.',
                'deleted_id': pk,
            },
            status=status.HTTP_200_OK,
        )


class SimulationHistoryListView(APIView):
    """GET /api/history/simulations/"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = SimulationHistory.objects.filter(user=request.user).select_related(
            'route_history'
        )
        return _list_paginated(request, queryset, SimulationHistorySerializer)


class SimulationHistoryDetailView(APIView):
    """DELETE /api/history/simulations/{id}/"""

    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        with transaction.atomic():
            record = SimulationHistory.objects.filter(id=pk, user=request.user).first()
            if not record:
                return _not_found_response()
            record.delete()
        return Response(
            {
                'status': 'success',
                'message': 'Simulation history record deleted.',
                'deleted_id': pk,
            },
            status=status.HTTP_200_OK,
        )
