"""
Django settings for WeatherRoute AI backend.
"""

import os
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.core.management.utils import get_random_secret_key
from dotenv import load_dotenv

from config.db_config import build_database_config
from weather.cache_backend import build_cache_config

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent

# Load environment variables from backend/.env when present (never overrides deployed env vars).
load_dotenv(BASE_DIR / '.env')

TRUE_ENV_VALUES = ('1', 'true', 'yes', 'on')


def _parse_csv_env(name, default='', env=None):
    env_map = os.environ if env is None else env
    raw_value = env_map.get(name)
    if raw_value is None:
        raw_value = default
    return [item.strip() for item in str(raw_value).split(',') if item.strip()]


def _parse_origins_env(name, default='', env=None):
    """Parse origin URLs safely: strip trailing slashes and forbid wildcard '*' origins."""
    parsed = []
    for item in _parse_csv_env(name, default, env=env):
        normalized = item.rstrip('/')
        if not normalized or normalized == '*':
            continue
        parsed.append(normalized)
    return parsed


def _parse_bool_env(name, default=False, env=None):
    env_map = os.environ if env is None else env
    raw = env_map.get(name)
    if raw is None or str(raw).strip() == '':
        return default
    return str(raw).strip().lower() in TRUE_ENV_VALUES


def _parse_int_env(name, default=0, env=None):
    env_map = os.environ if env is None else env
    raw = env_map.get(name)
    if raw is None or str(raw).strip() == '':
        return default
    try:
        return int(str(raw).strip())
    except ValueError:
        return default


def build_security_and_api_config(debug, env=None):
    """Build CORS, CSRF, cookie, reverse-proxy HTTPS, and DRF settings for dev vs Render prod."""
    env_map = os.environ if env is None else env

    cors_allowed_origins = _parse_origins_env(
        'CORS_ALLOWED_ORIGINS',
        'http://localhost:5173,http://127.0.0.1:5173',
        env=env_map,
    )
    csrf_trusted_origins = _parse_origins_env(
        'CSRF_TRUSTED_ORIGINS',
        'http://localhost:5173,http://127.0.0.1:5173',
        env=env_map,
    )

    session_cookie_secure = _parse_bool_env(
        'SESSION_COOKIE_SECURE',
        default=not debug,
        env=env_map,
    )
    csrf_cookie_secure = _parse_bool_env(
        'CSRF_COOKIE_SECURE',
        default=not debug,
        env=env_map,
    )

    default_samesite = 'Lax' if debug else 'None'
    session_cookie_samesite = (
        (env_map.get('SESSION_COOKIE_SAMESITE') or default_samesite).strip() or default_samesite
    )
    csrf_cookie_samesite = (
        (env_map.get('CSRF_COOKIE_SAMESITE') or default_samesite).strip() or default_samesite
    )

    renderers = ['rest_framework.renderers.JSONRenderer']
    if debug:
        renderers.append('rest_framework.renderers.BrowsableAPIRenderer')

    if not debug:
        secure_proxy_ssl_header = ('HTTP_X_FORWARDED_PROTO', 'https')
        secure_ssl_redirect = _parse_bool_env('SECURE_SSL_REDIRECT', default=True, env=env_map)
        secure_hsts_seconds = max(0, _parse_int_env('SECURE_HSTS_SECONDS', 31536000, env=env_map))
        secure_hsts_include_subdomains = _parse_bool_env(
            'SECURE_HSTS_INCLUDE_SUBDOMAINS', default=False, env=env_map
        )
        secure_hsts_preload = _parse_bool_env('SECURE_HSTS_PRELOAD', default=False, env=env_map)
    else:
        secure_proxy_ssl_header = None
        secure_ssl_redirect = False
        secure_hsts_seconds = 0
        secure_hsts_include_subdomains = False
        secure_hsts_preload = False

    return {
        'CORS_ALLOWED_ORIGINS': cors_allowed_origins,
        'CORS_ALLOW_ALL_ORIGINS': False,
        'CORS_ALLOW_CREDENTIALS': True,
        'CSRF_TRUSTED_ORIGINS': csrf_trusted_origins,
        'SESSION_COOKIE_HTTPONLY': True,
        'SESSION_COOKIE_SAMESITE': session_cookie_samesite,
        'SESSION_COOKIE_SECURE': session_cookie_secure,
        'SESSION_COOKIE_AGE': _parse_int_env('SESSION_COOKIE_AGE', 86400, env=env_map),
        'CSRF_COOKIE_HTTPONLY': False,
        'CSRF_COOKIE_SAMESITE': csrf_cookie_samesite,
        'CSRF_COOKIE_SECURE': csrf_cookie_secure,
        'SECURE_PROXY_SSL_HEADER': secure_proxy_ssl_header,
        'SECURE_SSL_REDIRECT': secure_ssl_redirect,
        'SECURE_HSTS_SECONDS': secure_hsts_seconds,
        'SECURE_HSTS_INCLUDE_SUBDOMAINS': secure_hsts_include_subdomains,
        'SECURE_HSTS_PRELOAD': secure_hsts_preload,
        'SECURE_CONTENT_TYPE_NOSNIFF': True,
        'DRF_RENDERER_CLASSES': renderers,
    }


DEBUG = _parse_bool_env('DEBUG', default=True)

SECRET_KEY = os.getenv('SECRET_KEY')
if not SECRET_KEY:
    if DEBUG:
        # Ephemeral dev-only key so local commands/tests work without hardcoded secrets.
        SECRET_KEY = get_random_secret_key()
    else:
        raise ImproperlyConfigured('SECRET_KEY environment variable must be set when DEBUG is False.')

ALLOWED_HOSTS = _parse_csv_env('ALLOWED_HOSTS', 'localhost,127.0.0.1')


# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # Third-party apps
    'rest_framework',
    'corsheaders',
    # WeatherRoute AI domain apps
    'routing',
    'weather',
    'risk_engine',
    'recommendations',
    'simulations',
    'accounts',
    'history',
    'workspace',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'config.middleware.StatelessAwareSessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'


# Database configuration (Neon PostgreSQL via DATABASE_URL, with SQLite local fallback)

DATABASES = build_database_config(BASE_DIR)
TEST_RUNNER = 'config.test_runner.NeonAwareDiscoverRunner'


# Password validation

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True


# Static files (WhiteNoise for reliable Django Admin assets on Render)

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STORAGES = {
    'default': {
        'BACKEND': 'django.core.files.storage.FileSystemStorage',
    },
    'staticfiles': {
        'BACKEND': (
            'whitenoise.storage.CompressedManifestStaticFilesStorage'
            if not DEBUG
            else 'django.contrib.staticfiles.storage.StaticFilesStorage'
        ),
    },
}


# Default primary key field type

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


_security_api_cfg = build_security_and_api_config(DEBUG)

# Django REST Framework

REST_FRAMEWORK = {
    'DEFAULT_RENDERER_CLASSES': _security_api_cfg['DRF_RENDERER_CLASSES'],
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'accounts.authentication.CsrfSessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.AllowAny',
    ],
    'EXCEPTION_HANDLER': 'config.exceptions.custom_exception_handler',
}


# CORS, CSRF, Session Cookie, and HTTPS Reverse-Proxy Security

CORS_ALLOWED_ORIGINS = _security_api_cfg['CORS_ALLOWED_ORIGINS']
CORS_ALLOW_ALL_ORIGINS = _security_api_cfg['CORS_ALLOW_ALL_ORIGINS']
CORS_ALLOW_CREDENTIALS = _security_api_cfg['CORS_ALLOW_CREDENTIALS']

CSRF_TRUSTED_ORIGINS = _security_api_cfg['CSRF_TRUSTED_ORIGINS']

SESSION_COOKIE_HTTPONLY = _security_api_cfg['SESSION_COOKIE_HTTPONLY']
SESSION_COOKIE_SAMESITE = _security_api_cfg['SESSION_COOKIE_SAMESITE']
SESSION_COOKIE_SECURE = _security_api_cfg['SESSION_COOKIE_SECURE']
SESSION_COOKIE_AGE = _security_api_cfg['SESSION_COOKIE_AGE']
SESSION_SAVE_EVERY_REQUEST = True

CSRF_COOKIE_HTTPONLY = _security_api_cfg['CSRF_COOKIE_HTTPONLY']
CSRF_COOKIE_SAMESITE = _security_api_cfg['CSRF_COOKIE_SAMESITE']
CSRF_COOKIE_SECURE = _security_api_cfg['CSRF_COOKIE_SECURE']

SECURE_PROXY_SSL_HEADER = _security_api_cfg['SECURE_PROXY_SSL_HEADER']
SECURE_SSL_REDIRECT = _security_api_cfg['SECURE_SSL_REDIRECT']
SECURE_HSTS_SECONDS = _security_api_cfg['SECURE_HSTS_SECONDS']
SECURE_HSTS_INCLUDE_SUBDOMAINS = _security_api_cfg['SECURE_HSTS_INCLUDE_SUBDOMAINS']
SECURE_HSTS_PRELOAD = _security_api_cfg['SECURE_HSTS_PRELOAD']
SECURE_CONTENT_TYPE_NOSNIFF = _security_api_cfg['SECURE_CONTENT_TYPE_NOSNIFF']


# Mapbox API configuration (server-side only; never expose to frontend)

MAPBOX_ACCESS_TOKEN = os.getenv('MAPBOX_ACCESS_TOKEN', '').strip()
MAPBOX_REQUEST_TIMEOUT_SECONDS = int(os.getenv('MAPBOX_REQUEST_TIMEOUT_SECONDS', '10'))


# Open-Meteo Forecast API configuration (no API key required)

OPEN_METEO_FORECAST_URL = os.getenv(
    'OPEN_METEO_FORECAST_URL',
    'https://api.open-meteo.com/v1/forecast',
).strip()
OPEN_METEO_TIMEOUT_SECONDS = _parse_int_env('OPEN_METEO_TIMEOUT_SECONDS', 10)
OPEN_METEO_CACHE_TTL_SECONDS = _parse_int_env('OPEN_METEO_CACHE_TTL_SECONDS', 1800)
OPEN_METEO_STALE_TTL_SECONDS = _parse_int_env('OPEN_METEO_STALE_TTL_SECONDS', 21600)
OPEN_METEO_RATE_LIMIT_COOLDOWN_SECONDS = _parse_int_env(
    'OPEN_METEO_RATE_LIMIT_COOLDOWN_SECONDS',
    60,
)
OPEN_METEO_BATCH_SIZE = max(1, min(50, _parse_int_env('OPEN_METEO_BATCH_SIZE', 25)))

CACHES = build_cache_config(
    DATABASES,
    default_timeout=OPEN_METEO_CACHE_TTL_SECONDS,
)
