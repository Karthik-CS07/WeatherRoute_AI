"""Automated unit and API tests for the routing application (mocked external APIs)."""

from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import requests
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from routing.services.directions_service import (
    calculate_eta,
    meters_to_miles,
    seconds_to_minutes,
)


def _mock_response(status_code=200, json_data=None, raise_json_error=False):
    resp = Mock()
    resp.status_code = status_code
    if raise_json_error:
        resp.json.side_effect = ValueError('Invalid JSON')
    else:
        resp.json.return_value = json_data
    return resp


def _geocode_payload(name, lon, lat):
    return {
        'type': 'FeatureCollection',
        'features': [
            {
                'type': 'Feature',
                'geometry': {'type': 'Point', 'coordinates': [lon, lat]},
                'properties': {
                    'full_address': name,
                    'feature_type': 'place',
                },
            }
        ],
    }


def _directions_route(distance, duration, coords):
    return {
        'distance': distance,
        'duration': duration,
        'geometry': {
            'type': 'LineString',
            'coordinates': coords,
        },
    }


class RoutingConversionsAndEtaTests(TestCase):
    """Tests for distance conversion, duration conversion, and preliminary ETA calculation."""

    def test_distance_conversion_meters_to_miles(self):
        self.assertEqual(meters_to_miles(385000), 239.23)
        self.assertEqual(meters_to_miles(1609.344), 1.0)

    def test_duration_conversion_seconds_to_minutes(self):
        self.assertEqual(seconds_to_minutes(14400), 240.0)
        self.assertEqual(seconds_to_minutes(5430), 90.5)

    def test_eta_calculation_preserves_user_timezone(self):
        central_tz = timezone(timedelta(hours=-6))
        departure = datetime(2026, 12, 17, 8, 0, 0, tzinfo=central_tz)

        eta = calculate_eta(departure, 14400)
        self.assertEqual(eta, '2026-12-17T12:00:00-06:00')

    def test_eta_calculation_returns_none_when_departure_omitted(self):
        self.assertIsNone(calculate_eta(None, 14400))


@override_settings(MAPBOX_ACCESS_TOKEN='pk.test-valid-mock-token')
class GeocodeEndpointTests(TestCase):
    """Tests for GET /api/routing/geocode/."""

    def setUp(self):
        self.client = APIClient()

    @patch('routing.services.mapbox_client.requests.get')
    def test_successful_geocoding(self, mock_get):
        mock_get.return_value = _mock_response(
            200,
            {
                'type': 'FeatureCollection',
                'features': [
                    {
                        'type': 'Feature',
                        'geometry': {'type': 'Point', 'coordinates': [-96.796856, 32.776272]},
                        'properties': {
                            'full_address': 'Dallas, Texas, United States',
                            'feature_type': 'place',
                        },
                    },
                    {
                        'type': 'Feature',
                        'geometry': {'type': 'Point', 'coordinates': [-123.317, 44.919]},
                        'properties': {
                            'full_address': 'Dallas, Oregon, United States',
                            'feature_type': 'place',
                        },
                    },
                ],
            },
        )

        response = self.client.get('/api/routing/geocode/', {'query': 'Dallas, Texas'})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['location']['location_name'], 'Dallas, Texas, United States')
        self.assertEqual(data['location']['latitude'], 32.776272)
        self.assertEqual(data['location']['longitude'], -96.796856)
        self.assertEqual(data['match_count'], 2)
        self.assertEqual(len(data['candidates']), 2)

    def test_missing_or_invalid_location_query(self):
        missing_resp = self.client.get('/api/routing/geocode/')
        self.assertEqual(missing_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(missing_resp.json()['status'], 'error')

        punctuation_resp = self.client.get('/api/routing/geocode/', {'query': '!!!'})
        self.assertEqual(punctuation_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(punctuation_resp.json()['error_code'], 'invalid_location')

    @patch('routing.services.mapbox_client.requests.get')
    def test_location_not_found(self, mock_get):
        mock_get.return_value = _mock_response(200, {'type': 'FeatureCollection', 'features': []})

        response = self.client.get('/api/routing/geocode/', {'query': 'Nonexistentville12345'})

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(response.json()['error_code'], 'location_not_found')


@override_settings(MAPBOX_ACCESS_TOKEN='pk.test-valid-mock-token')
class RouteGenerationEndpointTests(TestCase):
    """Tests for POST /api/routing/routes/."""

    def setUp(self):
        self.client = APIClient()
        self.url = '/api/routing/routes/'

    def _mock_geocode_then_directions(self, mock_get, directions_payload, directions_status=200):
        mock_get.side_effect = [
            _mock_response(200, _geocode_payload('Dallas, Texas, United States', -96.797, 32.7767)),
            _mock_response(200, _geocode_payload('Houston, Texas, United States', -95.3698, 29.7604)),
            _mock_response(directions_status, directions_payload),
        ]

    @patch('routing.services.mapbox_client.requests.get')
    def test_three_routes_returned_with_eta(self, mock_get):
        routes = [
            _directions_route(385000, 14400, [[-96.797, 32.7767], [-95.3698, 29.7604]]),
            _directions_route(410000, 15600, [[-96.797, 32.7767], [-96.1, 31.0], [-95.3698, 29.7604]]),
            _directions_route(425000, 16200, [[-96.797, 32.7767], [-97.0, 31.2], [-95.3698, 29.7604]]),
            # Extra 4th route from provider should be capped at 3
            _directions_route(440000, 17000, [[-96.797, 32.7767], [-95.3698, 29.7604]]),
        ]
        self._mock_geocode_then_directions(mock_get, {'code': 'Ok', 'routes': routes})

        response = self.client.post(
            self.url,
            {
                'origin': 'Dallas, Texas',
                'destination': 'Houston, Texas',
                'departure_datetime': '2026-12-17T08:00:00-06:00',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['route_count'], 3)
        self.assertFalse(data['metadata']['has_fewer_than_three_routes'])
        self.assertIsNone(data['metadata']['limitation_notice'])

        first = data['routes'][0]
        self.assertEqual(first['route_id'], 'route_1')
        self.assertEqual(first['route_name'], 'Route A')
        self.assertEqual(first['distance_meters'], 385000.0)
        self.assertEqual(first['distance_miles'], 239.23)
        self.assertEqual(first['duration_seconds'], 14400.0)
        self.assertEqual(first['duration_minutes'], 240.0)
        self.assertEqual(first['estimated_arrival_time'], '2026-12-17T12:00:00-06:00')
        self.assertEqual(first['geometry']['type'], 'LineString')
        self.assertEqual(first['origin_coordinates'], {'latitude': 32.7767, 'longitude': -96.797})
        self.assertEqual(
            first['destination_coordinates'], {'latitude': 29.7604, 'longitude': -95.3698}
        )
        self.assertEqual(data['routes'][1]['route_name'], 'Route B')
        self.assertEqual(data['routes'][2]['route_name'], 'Route C')

    @patch('routing.services.mapbox_client.requests.get')
    def test_one_route_returned_without_fabrication_or_departure(self, mock_get):
        routes = [_directions_route(385000, 14400, [[-96.797, 32.7767], [-95.3698, 29.7604]])]
        self._mock_geocode_then_directions(mock_get, {'code': 'Ok', 'routes': routes})

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['route_count'], 1)
        self.assertEqual(len(data['routes']), 1)
        self.assertIsNone(data['departure_datetime'])
        self.assertIsNone(data['routes'][0]['estimated_arrival_time'])
        self.assertTrue(data['metadata']['has_fewer_than_three_routes'])
        self.assertIn('only 1 driving route', data['metadata']['limitation_notice'])

    @patch('routing.services.mapbox_client.requests.get')
    def test_two_routes_returned_with_limitation_notice(self, mock_get):
        routes = [
            _directions_route(385000, 14400, [[-96.797, 32.7767], [-95.3698, 29.7604]]),
            _directions_route(402000, 15000, [[-96.797, 32.7767], [-96.0, 31.0], [-95.3698, 29.7604]]),
        ]
        self._mock_geocode_then_directions(mock_get, {'code': 'Ok', 'routes': routes})

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['route_count'], 2)
        self.assertEqual(len(data['routes']), 2)
        self.assertTrue(data['metadata']['has_fewer_than_three_routes'])
        self.assertIn('2 driving routes', data['metadata']['limitation_notice'])

    @patch('routing.services.mapbox_client.requests.get')
    def test_no_routes_returned(self, mock_get):
        self._mock_geocode_then_directions(mock_get, {'code': 'NoRoute', 'routes': []})

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Honolulu, Hawaii'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(response.json()['error_code'], 'no_route_available')

    @override_settings(MAPBOX_ACCESS_TOKEN='')
    def test_missing_mapbox_token_returns_configuration_error(self):
        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.json()['error_code'], 'configuration_error')

    @patch('routing.services.mapbox_client.requests.get')
    def test_invalid_api_credentials_never_leaks_token(self, mock_get):
        mock_get.return_value = _mock_response(401, {'message': 'Not Authorized - Invalid Token'})

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(response.json()['error_code'], 'invalid_credentials')
        self.assertNotIn('pk.test-valid-mock-token', response.content.decode('utf-8'))

    @patch('routing.services.mapbox_client.requests.get')
    def test_external_api_timeout(self, mock_get):
        mock_get.side_effect = requests.Timeout('Read timed out')

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_504_GATEWAY_TIMEOUT)
        self.assertEqual(response.json()['error_code'], 'upstream_timeout')

    @patch('routing.services.mapbox_client.requests.get')
    def test_external_api_rate_limit(self, mock_get):
        mock_get.return_value = _mock_response(429, {'message': 'Too Many Requests'})

        response = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'Houston, Texas'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(response.json()['error_code'], 'rate_limit_exceeded')

    def test_missing_required_inputs_and_same_locations(self):
        missing_origin = self.client.post(self.url, {'destination': 'Houston, Texas'}, format='json')
        self.assertEqual(missing_origin.status_code, status.HTTP_400_BAD_REQUEST)

        missing_dest = self.client.post(self.url, {'origin': 'Dallas, Texas'}, format='json')
        self.assertEqual(missing_dest.status_code, status.HTTP_400_BAD_REQUEST)

        same_loc = self.client.post(
            self.url,
            {'origin': 'Dallas, Texas', 'destination': 'dallas, texas'},
            format='json',
        )
        self.assertEqual(same_loc.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_departure_datetime(self):
        invalid_dt = self.client.post(
            self.url,
            {
                'origin': 'Dallas, Texas',
                'destination': 'Houston, Texas',
                'departure_datetime': 'not-a-valid-date',
            },
            format='json',
        )
        self.assertEqual(invalid_dt.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('departure_datetime', invalid_dt.json().get('details', {}))

        date_only = self.client.post(
            self.url,
            {
                'origin': 'Dallas, Texas',
                'destination': 'Houston, Texas',
                'departure_datetime': '2026-12-17',
            },
            format='json',
        )
        self.assertEqual(date_only.status_code, status.HTTP_400_BAD_REQUEST)
