"""Custom middleware helpers for WeatherRoute AI."""

from django.contrib.sessions.middleware import SessionMiddleware

STATELESS_SESSION_EXEMPT_PATHS = frozenset(
    {
        '/api/health/',
        '/api/health/db/',
        '/api/auth/csrf/',
    }
)


class StatelessAwareSessionMiddleware(SessionMiddleware):
    """Avoid loading or resaving DB sessions on stateless utility endpoints.

    With SESSION_SAVE_EVERY_REQUEST=True and a remote Neon PostgreSQL database,
    every request carrying a session cookie would otherwise query and update
    django_session (even on public health or CSRF endpoints), causing
    unnecessary database latency and row contention on page refresh.

    process_request stays inherited so request.session exists as a lazy store
    for AuthenticationMiddleware without executing any SQL query; process_response
    skips saving unmodified sessions for stateless utility routes.
    """

    def process_response(self, request, response):
        if request.path in STATELESS_SESSION_EXEMPT_PATHS:
            return response
        return super().process_response(request, response)
