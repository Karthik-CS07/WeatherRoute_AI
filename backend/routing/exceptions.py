"""Domain exceptions for the routing application."""


class RoutingError(Exception):
    """Base exception for routing errors mapped to structured JSON HTTP responses."""

    def __init__(self, message, status_code=400, error_code='routing_error', details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class ConfigurationError(RoutingError):
    """Raised when required server-side Mapbox configuration is missing or invalid."""

    def __init__(self, message='Mapbox API credentials are not configured on the server.'):
        super().__init__(message, status_code=503, error_code='configuration_error')


class InvalidLocationError(RoutingError):
    """Raised when location query text or coordinates fail validation."""

    def __init__(self, message, details=None):
        super().__init__(message, status_code=400, error_code='invalid_location', details=details)


class LocationNotFoundError(RoutingError):
    """Raised when geocoding finds no matching location."""

    def __init__(self, message='Location could not be found.'):
        super().__init__(message, status_code=404, error_code='location_not_found')


class InvalidCredentialsError(RoutingError):
    """Raised when Mapbox rejects the configured access token."""

    def __init__(
        self,
        message='Mapbox API rejected the configured credentials. Please verify MAPBOX_ACCESS_TOKEN.',
    ):
        super().__init__(message, status_code=502, error_code='invalid_credentials')


class RateLimitError(RoutingError):
    """Raised when the upstream routing/geocoding provider enforces rate limits."""

    def __init__(self, message='Mapbox API rate limit exceeded. Please retry shortly.'):
        super().__init__(message, status_code=429, error_code='rate_limit_exceeded')


class UpstreamTimeoutError(RoutingError):
    """Raised when Mapbox API requests time out."""

    def __init__(self, message='Request to Mapbox timed out. Please try again.'):
        super().__init__(message, status_code=504, error_code='upstream_timeout')


class UpstreamNetworkError(RoutingError):
    """Raised when a network or unexpected upstream HTTP failure occurs."""

    def __init__(self, message='Unable to communicate with the routing provider.'):
        super().__init__(message, status_code=502, error_code='upstream_network_error')


class NoRouteAvailableError(RoutingError):
    """Raised when no drivable route exists between origin and destination."""

    def __init__(self, message='No driving route is available between the specified locations.'):
        super().__init__(message, status_code=404, error_code='no_route_available')


class MalformedProviderResponseError(RoutingError):
    """Raised when the Mapbox response payload does not match expected schema."""

    def __init__(self, message='Received an unexpected response format from the routing provider.'):
        super().__init__(message, status_code=502, error_code='malformed_provider_response')
