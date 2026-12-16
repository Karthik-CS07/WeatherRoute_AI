"""Domain exceptions for the recommendations application."""


class RecommendationError(Exception):
    """Base exception for recommendation validation and evaluation errors."""

    def __init__(self, message, status_code=400, error_code='recommendation_error', details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class InvalidRouteEvaluationInputError(RecommendationError):
    """Raised when route, geometry, checkpoint, or risk data fails validation."""

    def __init__(self, message, error_code='invalid_route_data', details=None):
        super().__init__(message, status_code=400, error_code=error_code, details=details)


class InvalidRecommendationConfigError(RecommendationError):
    """Raised when recommendation thresholds or weights are invalid."""

    def __init__(self, message='Recommendation configuration contains invalid thresholds.'):
        super().__init__(
            message,
            status_code=500,
            error_code='invalid_recommendation_configuration',
        )
