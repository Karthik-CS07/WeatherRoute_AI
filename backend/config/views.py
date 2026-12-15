from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response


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
