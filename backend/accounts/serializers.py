"""Serializers for secure user registration and login."""

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

User = get_user_model()


def serialize_user(user):
    """Return safe, non-sensitive public user attributes."""
    return {
        'id': user.id,
        'username': user.username,
        'email': user.email,
        'date_joined': user.date_joined.isoformat() if user.date_joined else None,
    }


class RegisterSerializer(serializers.Serializer):
    """Validates new user registration with password confirmation and Django validators."""

    username = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        min_length=3,
        max_length=150,
        error_messages={
            'required': 'Username is required.',
            'blank': 'Username cannot be empty.',
            'min_length': 'Username must be at least 3 characters long.',
        },
    )
    email = serializers.EmailField(
        required=True,
        allow_blank=False,
        error_messages={
            'required': 'Email address is required.',
            'blank': 'Email address cannot be empty.',
            'invalid': 'Enter a valid email address.',
        },
    )
    password = serializers.CharField(
        required=True,
        allow_blank=False,
        write_only=True,
        style={'input_type': 'password'},
        error_messages={
            'required': 'Password is required.',
            'blank': 'Password cannot be empty.',
        },
    )
    confirm_password = serializers.CharField(
        required=True,
        allow_blank=False,
        write_only=True,
        style={'input_type': 'password'},
        error_messages={
            'required': 'Please confirm your password.',
            'blank': 'Password confirmation cannot be empty.',
        },
    )

    def validate_username(self, value):
        cleaned = value.strip()
        if User.objects.filter(username__iexact=cleaned).exists():
            raise serializers.ValidationError('A user with that username already exists.')
        return cleaned

    def validate_email(self, value):
        normalized = value.strip().lower()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError('An account with this email address already exists.')
        return normalized

    def validate(self, attrs):
        password = attrs.get('password')
        confirm_password = attrs.get('confirm_password')
        if password != confirm_password:
            raise serializers.ValidationError(
                {'confirm_password': ['Password and confirmation password do not match.']}
            )

        candidate = User(
            username=attrs.get('username', ''),
            email=attrs.get('email', ''),
        )
        try:
            validate_password(password, user=candidate)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)}) from exc

        return attrs

    def create(self, validated_data):
        return User.objects.create_user(
            username=validated_data['username'],
            email=validated_data['email'],
            password=validated_data['password'],
            is_staff=False,
            is_superuser=False,
        )


class LoginSerializer(serializers.Serializer):
    """Validates login credentials without leaking username/email existence."""

    username = serializers.CharField(
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        error_messages={
            'required': 'Username is required.',
            'blank': 'Username cannot be empty.',
        },
    )
    password = serializers.CharField(
        required=True,
        allow_blank=False,
        write_only=True,
        style={'input_type': 'password'},
        error_messages={
            'required': 'Password is required.',
            'blank': 'Password cannot be empty.',
        },
    )

    def validate(self, attrs):
        request = self.context.get('request')
        username = attrs['username'].strip()
        password = attrs['password']

        user = authenticate(request=request, username=username, password=password)
        if user is None or not user.is_active:
            raise serializers.ValidationError(
                {'non_field_errors': ['Invalid username or password.']}
            )

        attrs['user'] = user
        return attrs
