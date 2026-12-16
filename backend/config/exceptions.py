"""Custom DRF exception handling so database errors never leak credentials."""

from django.db import DatabaseError, InterfaceError, OperationalError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

from config.db_config import sanitize_database_error


def custom_exception_handler(exc, context):
    """Delegate normal DRF exceptions, and sanitize database connectivity errors."""
    response = exception_handler(exc, context)
    if response is not None:
        return response

    if isinstance(exc, (OperationalError, InterfaceError, DatabaseError)):
        return Response(
            {
                'status': 'error',
                'error_code': 'DATABASE_UNAVAILABLE',
                'message': sanitize_database_error(exc),
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    return None
