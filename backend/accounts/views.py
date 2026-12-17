"""Session-based authentication and CSRF REST views."""

from django.contrib.auth import login, logout
from django.db import IntegrityError, transaction
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.serializers import LoginSerializer, RegisterSerializer, serialize_user


def _extract_error_message(errors):
    if isinstance(errors, dict):
        if 'non_field_errors' in errors and errors['non_field_errors']:
            return str(errors['non_field_errors'][0])
        for messages in errors.values():
            nested = _extract_error_message(messages)
            if nested:
                return nested
    elif isinstance(errors, list) and errors:
        return str(errors[0])
    return 'Invalid authentication request.'


class CsrfTokenView(APIView):
    """GET /api/auth/csrf/ — Issue CSRF cookie and token without unnecessary session DB writes."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        token = get_token(request)
        return Response(
            {
                'status': 'success',
                'csrfToken': token,
            },
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_protect, name='dispatch')
class RegisterView(APIView):
    """POST /api/auth/register/ — Register a standard user account securely."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    'status': 'error',
                    'error_code': 'validation_error',
                    'message': _extract_error_message(serializer.errors),
                    'details': serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            with transaction.atomic():
                user = serializer.save()
        except IntegrityError:
            return Response(
                {
                    'status': 'error',
                    'error_code': 'duplicate_account',
                    'message': 'An account with this username or email already exists.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                'status': 'success',
                'message': 'Account registered successfully. Please sign in to continue.',
                'user': serialize_user(user),
            },
            status=status.HTTP_201_CREATED,
        )


@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    """POST /api/auth/login/ — Authenticate user and issue HttpOnly session cookie."""

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data, context={'request': request})
        if not serializer.is_valid():
            errors = serializer.errors
            is_auth_failure = 'non_field_errors' in errors
            return Response(
                {
                    'status': 'error',
                    'error_code': 'invalid_credentials' if is_auth_failure else 'validation_error',
                    'message': _extract_error_message(errors),
                    'details': {} if is_auth_failure else errors,
                },
                status=(
                    status.HTTP_401_UNAUTHORIZED
                    if is_auth_failure
                    else status.HTTP_400_BAD_REQUEST
                ),
            )

        user = serializer.validated_data['user']
        login(request, user)
        csrf_token = get_token(request)
        return Response(
            {
                'status': 'success',
                'message': 'Signed in successfully.',
                'authenticated': True,
                'user': serialize_user(user),
                'csrfToken': csrf_token,
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    """POST /api/auth/logout/ — Invalidate user session securely."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response(
            {
                'status': 'success',
                'message': 'Signed out successfully.',
                'authenticated': False,
            },
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """GET /api/auth/me/ — Return current authenticated user or 401 if unauthenticated."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(
            {
                'status': 'success',
                'authenticated': True,
                'user': serialize_user(request.user),
                'csrfToken': get_token(request),
            },
            status=status.HTTP_200_OK,
        )
