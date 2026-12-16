from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from config.db_config import DatabaseConnectionError, verify_database_connection


@api_view(['GET'])
def health_check(request):
    """Return service status to verify the backend API is running."""
    return Response(
        {
            'status': 'success',
            'message': 'WeatherRoute AI backend is running',
        },
        status=status.HTTP_200_OK,
    )


@api_view(['GET'])
def database_health_check(request):
    """Verify live database connectivity without exposing credentials."""
    try:
        details = verify_database_connection('default')
    except DatabaseConnectionError as exc:
        return Response(
            {
                'status': 'error',
                'connected': False,
                'message': str(exc),
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return Response(
        {
            'status': 'success',
            'connected': details['connected'],
            'database_vendor': details['vendor'],
            'ssl_required': details['ssl_required'],
        },
        status=status.HTTP_200_OK,
    )
