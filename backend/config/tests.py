from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured, RequestDataTooBig
from django.db import OperationalError
from django.test import TestCase
from rest_framework import status
from rest_framework.exceptions import NotAuthenticated
from rest_framework.test import APIClient

from config.db_config import (
    DatabaseConnectionError,
    build_database_config,
    sanitize_database_error,
)
from config.exceptions import custom_exception_handler
from config.settings import build_security_and_api_config
from weather.cache_backend import (
    WEATHER_CACHE_TABLE,
    SafeDatabaseCache,
    build_cache_config,
)


class HealthCheckEndpointTests(TestCase):
    """Tests for the Phase 1 backend health-check endpoint and CORS headers."""

    def setUp(self):
        self.client = APIClient()

    def test_health_check_returns_expected_payload(self):
        response = self.client.get('/api/health/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.json(),
            {
                'status': 'success',
                'message': 'WeatherRoute AI backend is running',
            },
        )

    def test_health_check_allows_configured_cors_origin(self):
        origin = settings.CORS_ALLOWED_ORIGINS[0]
        response = self.client.get('/api/health/', HTTP_ORIGIN=origin)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.headers.get('Access-Control-Allow-Origin'), origin)

    def test_required_domain_apps_are_registered(self):
        expected_apps = [
            'routing',
            'weather',
            'risk_engine',
            'recommendations',
            'simulations',
        ]
        for app_name in expected_apps:
            self.assertIn(app_name, settings.INSTALLED_APPS)

    def test_health_check_and_csrf_avoid_session_db_queries_when_authenticated(self):
        user_model = get_user_model()
        user = user_model.objects.create_user(
            username='health_probe_user',
            email='health@example.com',
            password='SafeTruckPassword!2026',
        )
        self.client.force_login(user)

        with self.assertNumQueries(0):
            health_resp = self.client.get('/api/health/')
        self.assertEqual(health_resp.status_code, status.HTTP_200_OK)

        with self.assertNumQueries(0):
            csrf_resp = self.client.get('/api/auth/csrf/')
        self.assertEqual(csrf_resp.status_code, status.HTTP_200_OK)


class DatabaseConfigAndHealthTests(TestCase):
    """Phase 10 tests for Neon PostgreSQL DATABASE_URL parsing and error sanitization."""

    def setUp(self):
        self.client = APIClient()
        self.base_dir = Path('C:/tmp/weatherroute_test')

    def test_database_url_parses_postgresql_and_enforces_ssl(self):
        config = build_database_config(
            self.base_dir,
            env={
                'DATABASE_URL': 'postgresql://user1:s3cr3t%21@ep-cool.us-east-2.aws.neon.tech/neondb?channel_binding=require',
                'DB_ENGINE': 'sqlite',
            },
        )
        default = config['default']
        self.assertEqual(default['ENGINE'], 'django.db.backends.postgresql')
        self.assertEqual(default['NAME'], 'neondb')
        self.assertEqual(default['USER'], 'user1')
        self.assertEqual(default['PASSWORD'], 's3cr3t!')
        self.assertEqual(default['HOST'], 'ep-cool.us-east-2.aws.neon.tech')
        self.assertEqual(default['PORT'], '5432')
        self.assertTrue(default['CONN_HEALTH_CHECKS'])
        self.assertEqual(default['OPTIONS']['sslmode'], 'require')
        self.assertEqual(default['OPTIONS']['channel_binding'], 'require')
        self.assertEqual(default['OPTIONS']['connect_timeout'], 15)

    def test_missing_database_url_falls_back_to_sqlite(self):
        config = build_database_config(self.base_dir, env={'DB_ENGINE': 'sqlite'})
        self.assertEqual(config['default']['ENGINE'], 'django.db.backends.sqlite3')
        self.assertEqual(config['default']['NAME'], self.base_dir / 'db.sqlite3')

    def test_invalid_database_url_raises_without_leaking_credentials(self):
        secret_url = 'mysql://secret_user:top_secret_pw@badhost.example.com/db'
        with self.assertRaises(ImproperlyConfigured) as ctx:
            build_database_config(self.base_dir, env={'DATABASE_URL': secret_url})
        self.assertNotIn('top_secret_pw', str(ctx.exception))
        self.assertNotIn('secret_user', str(ctx.exception))

        with self.assertRaises(ImproperlyConfigured):
            build_database_config(
                self.base_dir,
                env={
                    'DATABASE_URL': 'postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=disable',
                },
            )

        with self.assertRaises(ImproperlyConfigured):
            build_database_config(
                self.base_dir,
                env={'DATABASE_URL': 'your_neon_postgresql_connection_string'},
            )

    def test_sanitize_database_error_and_exception_handler_hide_secrets(self):
        timeout_msg = sanitize_database_error(
            OperationalError('connection to server at "secret.neon.tech" failed: timeout expired')
        )
        self.assertIn('timed out', timeout_msg.lower())
        self.assertNotIn('secret.neon.tech', timeout_msg)

        auth_msg = sanitize_database_error(
            OperationalError('FATAL: password authentication failed for user "neondb_owner"')
        )
        self.assertIn('authentication failed', auth_msg.lower())
        self.assertNotIn('neondb_owner', auth_msg)

        response = custom_exception_handler(
            OperationalError('connection refused to secret.neon.tech'),
            {},
        )
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data['error_code'], 'DATABASE_UNAVAILABLE')
        self.assertNotIn('secret.neon.tech', response.data['message'])

    def test_database_health_endpoint_success_and_failure(self):
        response = self.client.get('/api/health/db/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        body = response.json()
        self.assertEqual(body['status'], 'success')
        self.assertTrue(body['connected'])
        self.assertIn(body['database_vendor'], ('postgresql', 'sqlite'))

        with patch(
            'config.views.verify_database_connection',
            side_effect=DatabaseConnectionError('Database connection timed out.'),
        ):
            fail_response = self.client.get('/api/health/db/')
        self.assertEqual(fail_response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(fail_response.json()['connected'])

    def test_exception_handler_normalizes_drf_and_sanitizes_unexpected_errors(self):
        auth_resp = custom_exception_handler(NotAuthenticated(), {})
        self.assertEqual(auth_resp.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(auth_resp.data['status'], 'error')
        self.assertTrue(auth_resp.data['message'])

        runtime_resp = custom_exception_handler(
            RuntimeError('sensitive internal variable xyz_secret'),
            {},
        )
        self.assertEqual(runtime_resp.status_code, status.HTTP_500_INTERNAL_SERVER_ERROR)
        self.assertEqual(runtime_resp.data['status'], 'error')
        self.assertEqual(runtime_resp.data['error_code'], 'internal_server_error')
        self.assertNotIn('xyz_secret', runtime_resp.data['message'])

        too_big_resp = custom_exception_handler(
            RequestDataTooBig('Body exceeded DATA_UPLOAD_MAX_MEMORY_SIZE'),
            {'view': object()},
        )
        self.assertEqual(too_big_resp.status_code, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
        self.assertEqual(too_big_resp.data['error_code'], 'payload_too_large')

    def test_malformed_non_object_and_broken_json_bodies_return_clean_400_json(self):
        for endpoint in (
            '/api/routing/routes/',
            '/api/weather/route-checkpoints/',
            '/api/risk/assess-route/',
            '/api/recommendations/evaluate/',
            '/api/simulations/what-if/',
        ):
            list_resp = self.client.post(endpoint, ['unexpected', 'list'], format='json')
            self.assertEqual(list_resp.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(list_resp.json()['status'], 'error')

            broken_resp = self.client.post(
                endpoint,
                data='{not valid json',
                content_type='application/json',
            )
            self.assertEqual(broken_resp.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(broken_resp.json()['status'], 'error')


class RenderProductionSettingsTests(TestCase):
    """Phase 16 tests for conditional DEBUG=False HTTPS, cross-site cookie, static, and DRF settings."""

    def test_production_defaults_enable_https_cross_site_cookies_and_json_only(self):
        cfg = build_security_and_api_config(
            debug=False,
            env={
                'CORS_ALLOWED_ORIGINS': 'https://weatherroute.vercel.app/,*',
                'CSRF_TRUSTED_ORIGINS': 'https://weatherroute.vercel.app/',
            },
        )
        self.assertEqual(cfg['CORS_ALLOWED_ORIGINS'], ['https://weatherroute.vercel.app'])
        self.assertEqual(cfg['CSRF_TRUSTED_ORIGINS'], ['https://weatherroute.vercel.app'])
        self.assertFalse(cfg['CORS_ALLOW_ALL_ORIGINS'])
        self.assertTrue(cfg['CORS_ALLOW_CREDENTIALS'])

        self.assertEqual(cfg['SECURE_PROXY_SSL_HEADER'], ('HTTP_X_FORWARDED_PROTO', 'https'))
        self.assertTrue(cfg['SECURE_SSL_REDIRECT'])
        self.assertEqual(cfg['SECURE_HSTS_SECONDS'], 31536000)
        self.assertFalse(cfg['SECURE_HSTS_INCLUDE_SUBDOMAINS'])
        self.assertTrue(cfg['SECURE_CONTENT_TYPE_NOSNIFF'])

        self.assertTrue(cfg['SESSION_COOKIE_SECURE'])
        self.assertTrue(cfg['CSRF_COOKIE_SECURE'])
        self.assertEqual(cfg['SESSION_COOKIE_SAMESITE'], 'None')
        self.assertEqual(cfg['CSRF_COOKIE_SAMESITE'], 'None')
        self.assertEqual(cfg['DRF_RENDERER_CLASSES'], ['rest_framework.renderers.JSONRenderer'])

    def test_local_dev_preserves_http_lax_cookies_and_browsable_api(self):
        cfg = build_security_and_api_config(debug=True, env={})
        self.assertIsNone(cfg['SECURE_PROXY_SSL_HEADER'])
        self.assertFalse(cfg['SECURE_SSL_REDIRECT'])
        self.assertEqual(cfg['SECURE_HSTS_SECONDS'], 0)
        self.assertFalse(cfg['SESSION_COOKIE_SECURE'])
        self.assertFalse(cfg['CSRF_COOKIE_SECURE'])
        self.assertEqual(cfg['SESSION_COOKIE_SAMESITE'], 'Lax')
        self.assertEqual(cfg['CSRF_COOKIE_SAMESITE'], 'Lax')
        self.assertIn('rest_framework.renderers.BrowsableAPIRenderer', cfg['DRF_RENDERER_CLASSES'])

    def test_static_root_and_whitenoise_middleware_configured(self):
        self.assertIn('whitenoise.middleware.WhiteNoiseMiddleware', settings.MIDDLEWARE)
        sec_idx = settings.MIDDLEWARE.index('django.middleware.security.SecurityMiddleware')
        wn_idx = settings.MIDDLEWARE.index('whitenoise.middleware.WhiteNoiseMiddleware')
        self.assertEqual(wn_idx, sec_idx + 1)
        self.assertTrue(str(settings.STATIC_ROOT).endswith('staticfiles'))


class CacheConfigAndSafetyTests(TestCase):
    """Phase 16 tests for shared PostgreSQL weather cache selection and DB fault resilience."""

    def test_cache_backend_switches_between_postgresql_and_sqlite(self):
        pg_cache = build_cache_config(
            {'default': {'ENGINE': 'django.db.backends.postgresql'}},
            default_timeout=1800,
        )
        self.assertEqual(pg_cache['default']['BACKEND'], 'weather.cache_backend.SafeDatabaseCache')
        self.assertEqual(pg_cache['default']['LOCATION'], WEATHER_CACHE_TABLE)
        self.assertEqual(pg_cache['default']['TIMEOUT'], 1800)

        sqlite_cache = build_cache_config(
            {'default': {'ENGINE': 'django.db.backends.sqlite3'}},
            default_timeout=1800,
        )
        self.assertEqual(
            sqlite_cache['default']['BACKEND'],
            'django.core.cache.backends.locmem.LocMemCache',
        )

    def test_safe_database_cache_degrades_gracefully_on_db_errors(self):
        safe_cache = SafeDatabaseCache(WEATHER_CACHE_TABLE, {'TIMEOUT': 1800})
        with patch(
            'django.core.cache.backends.db.DatabaseCache.get',
            side_effect=OperationalError('db unavailable'),
        ):
            self.assertIsNone(safe_cache.get('k1'))
        with patch(
            'django.core.cache.backends.db.DatabaseCache.set',
            side_effect=OperationalError('db unavailable'),
        ):
            safe_cache.set('k1', {'v': 1})
        with patch(
            'django.core.cache.backends.db.DatabaseCache.get_many',
            side_effect=OperationalError('db unavailable'),
        ):
            self.assertEqual(safe_cache.get_many(['k1', 'k2']), {})
        with patch(
            'django.core.cache.backends.db.DatabaseCache.set_many',
            side_effect=OperationalError('db unavailable'),
        ):
            self.assertEqual(safe_cache.set_many({'k1': 1}), ['k1'])
