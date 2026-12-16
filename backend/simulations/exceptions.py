"""Domain exceptions for the simulations application."""


class SimulationError(Exception):
    """Base exception for What-If simulation validation and execution errors."""

    def __init__(self, message, status_code=400, error_code='simulation_error', details=None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.details = details


class InvalidSimulationInputError(SimulationError):
    """Raised when simulation overrides, profiles, delays, or route inputs are invalid."""

    def __init__(self, message, error_code='invalid_simulation_input', details=None):
        super().__init__(message, status_code=400, error_code=error_code, details=details)
