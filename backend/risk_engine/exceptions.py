"""Domain exceptions for the risk assessment engine."""


class RiskEngineError(Exception):
    """Base exception for risk assessment validation and calculation errors."""

    def __init__(self, message, status_code=400, error_code='risk_engine_error', details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class InvalidLoadProfileError(RiskEngineError):
    """Raised when an unsupported vehicle/load profile is supplied."""

    def __init__(self, message='Unsupported load profile.'):
        super().__init__(message, status_code=400, error_code='invalid_load_profile')


class InvalidWeatherInputError(RiskEngineError):
    """Raised when checkpoint weather values fail numeric or range validation."""

    def __init__(self, message='Weather data contains invalid values.', details=None):
        super().__init__(
            message,
            status_code=400,
            error_code='invalid_weather_input',
            details=details,
        )
