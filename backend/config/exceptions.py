"""Custom DRF exception handling for consistent, sanitized JSON error responses."""

import logging

from django.core.exceptions import RequestDataTooBig
from django.db import DatabaseError, InterfaceError, OperationalError
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler

from config.db_config import sanitize_database_error

logger = logging.getLogger(__name__)


def _extract_drf_detail_message(data):
    if isinstance(data, dict):
        if 'message' in data and data['message']:
            return str(data['message'])
        if 'detail' in data and data['detail']:
            return str(data['detail'])
        for value in data.values():
            if isinstance(value, list) and value:
                return str(value[0])
            if isinstance(value, str) and value:
                return value
    elif isinstance(data, list) and data:
        return str(data[0])
    return 'Request could not be completed.'


def custom_exception_handler(exc, context):
    """Normalize DRF exceptions and sanitize unexpected DB/server errors."""
    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(response.data, dict) and 'status' not in response.data:
            detail_msg = _extract_drf_detail_message(response.data)
            error_code = getattr(exc, 'default_code', 'request_error') or 'request_error'
            normalized = {
                **response.data,
                'status': 'error',
                'error_code': str(error_code),
                'message': detail_msg,
            }
            response.data = normalized
        elif isinstance(response.data, list):
            response.data = {
                'status': 'error',
                'error_code': str(getattr(exc, 'default_code', 'request_error')),
                'message': _extract_drf_detail_message(response.data),
                'details': response.data,
            }
        return response

    if isinstance(exc, RequestDataTooBig):
        logger.warning('Rejected oversized request body cleanly (413): %s', type(exc).__name__)
        return Response(
            {
                'status': 'error',
                'error_code': 'payload_too_large',
                'message': (
                    'Request payload exceeds the maximum allowed upload size. '
                    'Large transient forecast caches are excluded automatically; simplify or clear unused panels before syncing.'
                ),
            },
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )

    if isinstance(exc, (OperationalError, InterfaceError, DatabaseError)):
        logger.warning('Database error intercepted by exception handler: %s', type(exc).__name__)
        return Response(
            {
                'status': 'error',
                'error_code': 'DATABASE_UNAVAILABLE',
                'message': sanitize_database_error(exc),
            },
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    view = context.get('view') if isinstance(context, dict) else None
    view_name = type(view).__name__ if view is not None else 'UnknownView'
    logger.exception('Unhandled API exception in %s', view_name)
    return Response(
        {
            'status': 'error',
            'error_code': 'internal_server_error',
            'message': 'An unexpected server error occurred. Please try again.',
        },
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
