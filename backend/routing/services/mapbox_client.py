"""Shared HTTP client for Mapbox API requests with credential protection."""

import requests
from django.conf import settings

from routing.exceptions import (
    ConfigurationError,
    InvalidCredentialsError,
    MalformedProviderResponseError,
    RateLimitError,
    RoutingError,
    UpstreamNetworkError,
    UpstreamTimeoutError,
)

PLACEHOLDER_TOKEN_PREFIXES = ('your_', 'replace_', 'pk.example')


def get_mapbox_token():
    """Return the configured Mapbox access token or raise ConfigurationError."""
    token = getattr(settings, 'MAPBOX_ACCESS_TOKEN', '').strip()
    if not token or token.lower().startswith(PLACEHOLDER_TOKEN_PREFIXES):
        raise ConfigurationError(
            'MAPBOX_ACCESS_TOKEN is missing or still set to a placeholder on the server.'
        )
    return token


def mapbox_get(url, params=None):
    """
    Execute an authenticated GET request to a Mapbox endpoint.

    Never leaks the access token or raw exception URLs in raised errors.
    """
    token = get_mapbox_token()
    query_params = dict(params or {})
    query_params['access_token'] = token

    timeout = getattr(settings, 'MAPBOX_REQUEST_TIMEOUT_SECONDS', 10)

    try:
        response = requests.get(url, params=query_params, timeout=timeout)
    except requests.Timeout as exc:
        raise UpstreamTimeoutError(
            'Mapbox service request timed out. Please try again.'
        ) from exc
    except requests.RequestException as exc:
        # Deliberately omit raw exception text because requests may include the full URL with token.
        raise UpstreamNetworkError(
            'Network error occurred while contacting the Mapbox API.'
        ) from exc

    if response.status_code in (401, 403):
        raise InvalidCredentialsError()

    if response.status_code == 429:
        raise RateLimitError()

    try:
        payload = response.json()
    except ValueError as exc:
        if response.status_code >= 500:
            raise UpstreamNetworkError('Mapbox service returned an upstream error.') from exc
        raise MalformedProviderResponseError() from exc

    if not isinstance(payload, dict):
        raise MalformedProviderResponseError()

    if response.status_code >= 500:
        raise UpstreamNetworkError('Mapbox service is temporarily unavailable.')

    if response.status_code >= 400:
        provider_message = payload.get('message')
        safe_message = (
            str(provider_message)
            if isinstance(provider_message, str) and provider_message.strip()
            else f'Mapbox request failed with status {response.status_code}.'
        )
        raise RoutingError(safe_message, status_code=400, error_code='provider_bad_request')

    return payload
