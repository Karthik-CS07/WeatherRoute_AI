from django.conf import settings
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient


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
