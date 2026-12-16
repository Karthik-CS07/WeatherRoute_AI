"""Domain exceptions for the weather application."""


class WeatherError(Exception):
    """Base exception for weather and checkpoint errors mapped to JSON HTTP responses."""

    def __init__(self, message, status_code=400, error_code='weather_error', details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class InvalidCoordinatesError(WeatherError):
    """Raised when latitude or longitude values are missing or out of range."""

    def __init__(self, message='Coordinates must include valid latitude and longitude values.'):
        super().__init__(message, status_code=400, error_code='invalid_coordinates')


class InvalidRouteGeometryError(WeatherError):
    """Raised when route geometry, distance, or duration fails validation."""

    def __init__(self, message='Route geometry must be a valid GeoJSON LineString.'):
        super().__init__(message, status_code=400, error_code='invalid_route_geometry')


class InvalidDepartureTimeError(WeatherError):
    """Raised when departure datetime is missing or invalid."""

    def __init__(self, message='A valid timezone-aware departure_datetime is required.'):
        super().__init__(message, status_code=400, error_code='invalid_departure_datetime')


class WeatherTimeoutError(WeatherError):
    """Raised when Open-Meteo API requests time out."""

    def __init__(self, message='Open-Meteo weather service timed out. Please try again.'):
        super().__init__(message, status_code=504, error_code='weather_timeout')


class WeatherRateLimitError(WeatherError):
    """Raised when Open-Meteo enforces rate limits."""

    def __init__(self, message='Open-Meteo API rate limit exceeded. Please retry shortly.'):
        super().__init__(message, status_code=429, error_code='weather_rate_limit')


class WeatherServiceUnavailableError(WeatherError):
    """Raised when Open-Meteo is unreachable or returns a server error."""

    def __init__(self, message='Unable to retrieve forecast data from Open-Meteo.'):
        super().__init__(message, status_code=502, error_code='weather_service_unavailable')


class MalformedWeatherResponseError(WeatherError):
    """Raised when the Open-Meteo payload does not match expected schema."""

    def __init__(self, message='Received a malformed weather response from Open-Meteo.'):
        super().__init__(message, status_code=502, error_code='malformed_weather_response')
