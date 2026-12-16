"""Database configuration, URL parsing, SSL enforcement, and safe diagnostics."""

import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured
from django.db import DatabaseError, InterfaceError, OperationalError, connections

ALLOWED_PG_SCHEMES = ('postgresql', 'postgres')
REQUIRED_SSL_MODES = ('require', 'verify-ca', 'verify-full')
DISALLOWED_SSL_MODES_WHEN_REQUIRED = ('disable', 'allow', 'prefer')
ALLOWED_CHANNEL_BINDING_MODES = ('require', 'prefer', 'disable')

DEFAULT_DB_CONNECT_TIMEOUT_SECONDS = 15
DEFAULT_DB_CONN_MAX_AGE_SECONDS = 60


class DatabaseConnectionError(Exception):
    """Sanitized database connectivity error safe to expose in diagnostics."""


def _parse_bool(value, default=True):
    if value is None or str(value).strip() == '':
        return default
    return str(value).strip().lower() in ('1', 'true', 'yes', 'on')


def _parse_non_negative_int(value, default, env_name):
    if value is None or str(value).strip() == '':
        return default
    try:
        parsed = int(str(value).strip())
    except ValueError as exc:
        raise ImproperlyConfigured(f'{env_name} must be a valid integer.') from exc
    if parsed < 0:
        raise ImproperlyConfigured(f'{env_name} must be zero or positive.')
    return parsed


def _parse_positive_int(value, default, env_name):
    parsed = _parse_non_negative_int(value, default, env_name)
    if parsed <= 0:
        raise ImproperlyConfigured(f'{env_name} must be a positive integer.')
    return parsed


def _looks_like_placeholder(raw_url):
    lowered = raw_url.lower()
    return (
        lowered.startswith('your_')
        or 'your_neon_postgresql' in lowered
        or '<' in raw_url
        or '>' in raw_url
        or 'username:password@ep-example' in lowered
    )


def build_database_config(base_dir, env=None):
    """
    Build Django's DATABASES setting from environment variables.

    Precedence:
    1. DATABASE_URL -> PostgreSQL (SSL required by default; never falls back to SQLite).
    2. DB_ENGINE=postgresql -> Manual DB_* PostgreSQL settings.
    3. Local SQLite fallback when neither DATABASE_URL nor DB_ENGINE=postgresql is set.
    """
    env_map = os.environ if env is None else env
    raw_url = (env_map.get('DATABASE_URL') or '').strip()

    connect_timeout = _parse_positive_int(
        env_map.get('DB_CONNECT_TIMEOUT'),
        DEFAULT_DB_CONNECT_TIMEOUT_SECONDS,
        'DB_CONNECT_TIMEOUT',
    )
    conn_max_age = _parse_non_negative_int(
        env_map.get('DB_CONN_MAX_AGE'),
        DEFAULT_DB_CONN_MAX_AGE_SECONDS,
        'DB_CONN_MAX_AGE',
    )
    # Persistent connections block PostgreSQL DROP DATABASE during Django test teardown.
    if env is None and len(sys.argv) > 1 and sys.argv[1] == 'test':
        conn_max_age = 0

    if raw_url:
        if _looks_like_placeholder(raw_url) or '://' not in raw_url:
            raise ImproperlyConfigured(
                'Invalid DATABASE_URL configuration. Provide a valid postgresql:// connection string.'
            )

        parsed = urlparse(raw_url)
        scheme = (parsed.scheme or '').lower()
        if scheme not in ALLOWED_PG_SCHEMES:
            raise ImproperlyConfigured(
                'Unsupported DATABASE_URL scheme. Expected postgresql:// or postgres://.'
            )

        db_name = unquote((parsed.path or '').lstrip('/'))
        host = parsed.hostname
        if not host or not db_name:
            raise ImproperlyConfigured(
                'DATABASE_URL must include both a database hostname and database name.'
            )

        try:
            port = parsed.port or 5432
        except ValueError as exc:
            raise ImproperlyConfigured(
                'DATABASE_URL contains an invalid port number.'
            ) from exc

        if port < 1 or port > 65535:
            raise ImproperlyConfigured('DATABASE_URL port must be between 1 and 65535.')

        user = unquote(parsed.username) if parsed.username else ''
        password = unquote(parsed.password) if parsed.password else ''
        query = parse_qs(parsed.query, keep_blank_values=False)

        require_ssl = _parse_bool(env_map.get('DB_SSL_REQUIRE'), default=True)
        requested_sslmode = (
            (query.get('sslmode', [None])[0] or env_map.get('DB_SSLMODE') or '')
            .strip()
            .lower()
        )

        if require_ssl:
            if requested_sslmode in DISALLOWED_SSL_MODES_WHEN_REQUIRED:
                raise ImproperlyConfigured(
                    'SSL is required for PostgreSQL connections; sslmode cannot be disabled.'
                )
            sslmode = requested_sslmode or 'require'
            if sslmode not in REQUIRED_SSL_MODES:
                raise ImproperlyConfigured(
                    'Unsupported DB sslmode. Expected require, verify-ca, or verify-full.'
                )
        else:
            sslmode = requested_sslmode or 'prefer'

        options = {
            'sslmode': sslmode,
            'connect_timeout': connect_timeout,
        }

        channel_binding = (query.get('channel_binding', [None])[0] or '').strip().lower()
        if channel_binding in ALLOWED_CHANNEL_BINDING_MODES:
            options['channel_binding'] = channel_binding

        return {
            'default': {
                'ENGINE': 'django.db.backends.postgresql',
                'NAME': db_name,
                'USER': user,
                'PASSWORD': password,
                'HOST': host,
                'PORT': str(port),
                'CONN_MAX_AGE': conn_max_age,
                'CONN_HEALTH_CHECKS': True,
                'OPTIONS': options,
            }
        }

    db_engine = (env_map.get('DB_ENGINE') or 'sqlite').strip().lower()
    if db_engine in ('postgresql', 'postgres', 'psql'):
        manual_sslmode = (env_map.get('DB_SSLMODE') or 'prefer').strip().lower()
        return {
            'default': {
                'ENGINE': 'django.db.backends.postgresql',
                'NAME': env_map.get('DB_NAME', 'weatherroute_ai'),
                'USER': env_map.get('DB_USER', 'postgres'),
                'PASSWORD': env_map.get('DB_PASSWORD', ''),
                'HOST': env_map.get('DB_HOST', 'localhost'),
                'PORT': env_map.get('DB_PORT', '5432'),
                'CONN_MAX_AGE': conn_max_age,
                'CONN_HEALTH_CHECKS': True,
                'OPTIONS': {
                    'sslmode': manual_sslmode,
                    'connect_timeout': connect_timeout,
                },
            }
        }

    sqlite_name = (env_map.get('DB_NAME') or 'db.sqlite3').strip() or 'db.sqlite3'
    return {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': Path(base_dir) / sqlite_name,
        }
    }


def sanitize_database_error(exc):
    """Return an actionable database error message without exposing credentials or hosts."""
    message = str(exc or '').lower()

    if 'timeout' in message or 'timed out' in message or 'expired' in message:
        return (
            'Database connection timed out. Verify network connectivity and '
            'PostgreSQL compute availability.'
        )
    if (
        'password authentication failed' in message
        or 'authentication failed' in message
        or 'pg_hba.conf' in message
        or ('role ' in message and 'does not exist' in message)
    ):
        return 'Database authentication failed. Verify configured database credentials.'
    if (
        'ssl' in message
        or 'could not translate host name' in message
        or 'name or service not known' in message
        or 'connection refused' in message
        or 'could not connect' in message
        or 'server closed the connection' in message
    ):
        return (
            'Unable to establish a PostgreSQL connection. Verify DATABASE_URL, '
            'SSL requirements, and database availability.'
        )
    if 'does not exist' in message and 'database' in message:
        return 'Configured database does not exist or migrations have not been initialized.'
    return 'Database service error occurred.'


def verify_database_connection(alias='default'):
    """Execute a lightweight query against the configured database without falling back."""
    conn = connections[alias]
    try:
        conn.ensure_connection()
        with conn.cursor() as cursor:
            cursor.execute('SELECT 1;')
            row = cursor.fetchone()
        vendor = conn.vendor
        return {
            'connected': bool(row and row[0] == 1),
            'vendor': vendor,
            'ssl_required': vendor == 'postgresql',
        }
    except (OperationalError, InterfaceError, DatabaseError) as exc:
        raise DatabaseConnectionError(sanitize_database_error(exc)) from exc
