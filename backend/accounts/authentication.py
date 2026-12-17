"""DRF session authentication helper with explicit 401 header and CSRF enforcement."""

from rest_framework.authentication import SessionAuthentication


class CsrfSessionAuthentication(SessionAuthentication):
    """SessionAuthentication returning HTTP 401 for unauthenticated requests while enforcing CSRF."""

    def authenticate_header(self, request):
        return 'Session'
