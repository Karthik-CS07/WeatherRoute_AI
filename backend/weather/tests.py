"""Automated unit and API tests for the weather application (mocked Open-Meteo)."""

from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import requests
from django.core.cache import cache
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from weather.exceptions import InvalidCoordinatesError
from weather.services.open_meteo_service import fetch_hourly_forecast
from weather.services.weather_checkpoint_service import (
    calculate_checkpoint_arrival_time,
    generate_route_checkpoints,
    select_checkpoint_spacing,
)
from weather.services.weather_matching_service import match_forecast_to_arrival


def _mock_open_meteo_response(status_code=200, json_data=None):
    resp = Mock()
    resp.status_code = status_code
    resp.json.return_value = json_data
    return resp


def _sample_hourly_payload(start_utc=None, hours=48, overrides=None):
    base = start_utc or datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
    times = [(base + timedelta(hours=i)).strftime('%Y-%m-%dT%H:%M') for i in range(hours)]

    hourly = {
        'time': times,
        'temperature_2m': [18.0 + (i % 5) for i in range(hours)],
        'relative_humidity_2m': [60 + (i % 10) for i in range(hours)],
        'wind_speed_10m': [15.0 + i * 0.2 for i in range(hours)],
        'wind_gusts_10m': [25.0 + i * 0.3 for i in range(hours)],
        'precipitation': [0.0 for _ in range(hours)],
        'rain': [0.0 for _ in range(hours)],
        'snowfall': [0.0 for _ in range(hours)],
        'weather_code': [1 for _ in range(hours)],
        'visibility': [16000.0 for _ in range(hours)],
    }

    if overrides:
        hourly.update(overrides)

    return {'latitude': 32.78, 'longitude': -96.8, 'hourly': hourly}


class CheckpointGenerationAndEtaTests(TestCase):
    """Tests for checkpoint spacing, geometry interpolation, ordering, and arrival time."""

    def test_checkpoint_spacing_selection(self):
        self.assertEqual(select_checkpoint_spacing(35.0), 10)
        self.assertEqual(select_checkpoint_spacing(200.0), 25)
        self.assertEqual(select_checkpoint_spacing(350.0), 50)

    def test_checkpoint_generation_ordering_and_distances(self):
        central_tz = timezone(timedelta(hours=-6))
        departure = datetime(2026, 12, 17, 8, 0, 0, tzinfo=central_tz)
        geometry = {
            'type': 'LineString',
            'coordinates': [
                [-96.797, 32.7767],
                [-96.100, 31.2500],
                [-95.3698, 29.7604],
            ],
        }

        result = generate_route_checkpoints(
            route_id='route_1',
            geometry=geometry,
            distance_miles=200.0,
            duration_seconds=14400.0,
            departure_datetime=departure,
        )

        self.assertEqual(result['spacing_miles'], 25)
        checkpoints = result['checkpoints']
        self.assertEqual(len(checkpoints), 9)  # 0, 25, 50, 75, 100, 125, 150, 175, 200

        orders = [cp['checkpoint_order'] for cp in checkpoints]
        self.assertEqual(orders, list(range(1, 10)))

        distances = [cp['distance_from_origin_miles'] for cp in checkpoints]
        self.assertEqual(distances, [0.0, 25.0, 50.0, 75.0, 100.0, 125.0, 150.0, 175.0, 200.0])

        # 50 miles of 200 miles over 4 hours = +1 hour
        self.assertEqual(checkpoints[2]['estimated_arrival_time'], '2026-12-17T09:00:00-06:00')
        # Destination = +4 hours
        self.assertEqual(checkpoints[-1]['estimated_arrival_time'], '2026-12-17T12:00:00-06:00')

    def test_calculate_checkpoint_arrival_time_preserves_timezone(self):
        ist = timezone(timedelta(hours=5, minutes=30))
        departure = datetime(2026, 12, 17, 8, 0, 0, tzinfo=ist)

        eta = calculate_checkpoint_arrival_time(
            departure_datetime=departure,
            total_duration_seconds=14400,
            distance_from_origin_miles=50,
            total_distance_miles=200,
        )
        self.assertEqual(eta.isoformat(), '2026-12-17T09:00:00+05:30')


class OpenMeteoAndMatchingTests(TestCase):
    """Tests for Open-Meteo API client, caching, matching, out-of-range, and missing fields."""

    def setUp(self):
        cache.clear()

    @patch('weather.services.open_meteo_service.requests.get')
    def test_successful_weather_fetch_and_cache(self, mock_get):
        mock_get.return_value = _mock_open_meteo_response(200, _sample_hourly_payload())

        first = fetch_hourly_forecast(32.7767, -96.797)
        second = fetch_hourly_forecast(32.7767, -96.797)

        self.assertEqual(first, second)
        self.assertEqual(mock_get.call_count, 1)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_invalid_coordinates_rejected(self, mock_get):
        with self.assertRaises(InvalidCoordinatesError):
            fetch_hourly_forecast(95.0, -96.797)
        with self.assertRaises(InvalidCoordinatesError):
            fetch_hourly_forecast(32.7, -200.0)
        mock_get.assert_not_called()

    def test_weather_forecast_matching_closest_hour(self):
        payload = _sample_hourly_payload(
            start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc),
            hours=12,
        )
        # 14:20 UTC == 08:20-06:00 -> closest slot is 14:00 UTC (20 min offset)
        central_tz = timezone(timedelta(hours=-6))
        arrival = datetime(2026, 12, 17, 8, 20, 0, tzinfo=central_tz)

        matched = match_forecast_to_arrival(payload, arrival)
        self.assertTrue(matched['available'])
        self.assertFalse(matched['partial_data'])
        self.assertEqual(matched['forecast_time'], '2026-12-17T08:00:00-06:00')
        self.assertEqual(matched['match_offset_minutes'], 20.0)
        self.assertEqual(matched['temperature_c'], 20.0)  # index 2 -> 18 + 2
        self.assertEqual(matched['weather_description'], 'Mainly clear')
        self.assertEqual(matched['visibility_m'], 16000.0)

    def test_forecast_outside_available_time_range(self):
        payload = _sample_hourly_payload(
            start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc),
            hours=48,
        )
        far_future = datetime(2026, 12, 25, 12, 0, 0, tzinfo=timezone.utc)

        matched = match_forecast_to_arrival(payload, far_future)
        self.assertFalse(matched['available'])
        self.assertIsNone(matched['forecast_time'])
        self.assertIn('outside the available forecast horizon', matched['unavailable_reason'])

    def test_missing_weather_fields_marks_partial_data(self):
        payload = _sample_hourly_payload(
            start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc),
            hours=5,
            overrides={
                'wind_gusts_10m': [None] * 5,
                'visibility': [None] * 5,
            },
        )
        arrival = datetime(2026, 12, 17, 13, 0, 0, tzinfo=timezone.utc)

        matched = match_forecast_to_arrival(payload, arrival)
        self.assertTrue(matched['available'])
        self.assertTrue(matched['partial_data'])
        self.assertIsNone(matched['wind_gusts_kmh'])
        self.assertIsNone(matched['visibility_m'])
        self.assertEqual(matched['missing_fields'], ['wind_gusts_kmh', 'visibility_m'])


class WeatherApiEndpointTests(TestCase):
    """API tests for POST /api/weather/route-checkpoints/ and GET /api/weather/forecast/."""

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.url = '/api/weather/route-checkpoints/'
        self.valid_body = {
            'route_id': 'route_1',
            'geometry': {
                'type': 'LineString',
                'coordinates': [
                    [-96.797, 32.7767],
                    [-95.3698, 29.7604],
                ],
            },
            'distance_miles': 240.0,
            'duration_seconds': 14400.0,
            'departure_datetime': '2026-12-17T08:00:00-06:00',
        }

    @patch('weather.services.open_meteo_service.requests.get')
    def test_route_checkpoints_endpoint_success(self, mock_get):
        mock_get.return_value = _mock_open_meteo_response(
            200,
            _sample_hourly_payload(start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)),
        )

        response = self.client.post(self.url, self.valid_body, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['route_id'], 'route_1')
        self.assertEqual(data['spacing_miles'], 25)
        self.assertEqual(data['checkpoint_count'], len(data['checkpoints']))
        self.assertEqual(data['summary']['available_count'], data['checkpoint_count'])

        first_cp = data['checkpoints'][0]
        self.assertEqual(first_cp['checkpoint_id'], 'checkpoint_1')
        self.assertEqual(first_cp['checkpoint_order'], 1)
        self.assertEqual(first_cp['distance_from_origin_miles'], 0.0)
        self.assertTrue(first_cp['weather']['available'])
        self.assertEqual(first_cp['weather']['forecast_time'], '2026-12-17T08:00:00-06:00')

    @patch('weather.services.open_meteo_service.requests.get')
    def test_route_checkpoints_out_of_range_preserves_checkpoints(self, mock_get):
        mock_get.return_value = _mock_open_meteo_response(
            200,
            _sample_hourly_payload(start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc), hours=24),
        )
        future_body = dict(self.valid_body, departure_datetime='2026-12-28T08:00:00-06:00')

        response = self.client.post(self.url, future_body, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertGreater(data['checkpoint_count'], 0)
        self.assertEqual(data['summary']['available_count'], 0)
        self.assertEqual(data['summary']['unavailable_count'], data['checkpoint_count'])
        self.assertFalse(data['checkpoints'][0]['weather']['available'])

    @patch('weather.services.open_meteo_service.requests.get')
    def test_open_meteo_network_failure_returns_502(self, mock_get):
        mock_get.side_effect = requests.ConnectionError('Connection refused')

        response = self.client.post(self.url, self.valid_body, format='json')

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(response.json()['error_code'], 'weather_service_unavailable')

    def test_invalid_route_geometry_rejected(self):
        bad_geom = dict(self.valid_body, geometry={'type': 'Point', 'coordinates': [-96.8, 32.7]})
        resp1 = self.client.post(self.url, bad_geom, format='json')
        self.assertEqual(resp1.status_code, status.HTTP_400_BAD_REQUEST)

        empty_coords = dict(self.valid_body, geometry={'type': 'LineString', 'coordinates': []})
        resp2 = self.client.post(self.url, empty_coords, format='json')
        self.assertEqual(resp2.status_code, status.HTTP_400_BAD_REQUEST)

    def test_invalid_departure_datetime_rejected(self):
        bad_dt = dict(self.valid_body, departure_datetime='invalid-datetime')
        resp1 = self.client.post(self.url, bad_dt, format='json')
        self.assertEqual(resp1.status_code, status.HTTP_400_BAD_REQUEST)

        missing_dt = dict(self.valid_body)
        missing_dt.pop('departure_datetime')
        resp2 = self.client.post(self.url, missing_dt, format='json')
        self.assertEqual(resp2.status_code, status.HTTP_400_BAD_REQUEST)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_coordinate_forecast_endpoint(self, mock_get):
        mock_get.return_value = _mock_open_meteo_response(
            200,
            _sample_hourly_payload(start_utc=datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)),
        )

        ok_resp = self.client.get(
            '/api/weather/forecast/',
            {
                'latitude': 32.7767,
                'longitude': -96.797,
                'timestamp': '2026-12-17T08:00:00-06:00',
            },
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(ok_resp.json()['weather']['available'])

        bad_resp = self.client.get(
            '/api/weather/forecast/',
            {'latitude': 120.0, 'longitude': -96.797},
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)


class RouteForecast48HourEndpointTests(TestCase):
    """Tests for POST /api/weather/route-forecast/ (0-48h exploratory forecast + risk)."""

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.url = '/api/weather/route-forecast/'
        self.checkpoints = [
            {
                'checkpoint_id': 'checkpoint_1',
                'checkpoint_order': 1,
                'latitude': 32.78,
                'longitude': -96.80,
                'distance_from_origin_miles': 0.0,
                'estimated_arrival_time': '2026-12-17T08:00:00-06:00',
            },
            {
                'checkpoint_id': 'checkpoint_2',
                'checkpoint_order': 2,
                'latitude': 29.76,
                'longitude': -95.36,
                'distance_from_origin_miles': 240.0,
                'estimated_arrival_time': '2026-12-17T12:00:00-06:00',
            },
        ]

    @patch('weather.services.open_meteo_service.requests.get')
    def test_successful_48h_forecast_and_selected_time_risk(self, mock_get):
        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        hours = 72
        wind_speeds = [10.0] * hours
        wind_gusts = [18.0] * hours
        # Simulate strong crosswind at +12h
        wind_speeds[12] = 55.0
        wind_gusts[12] = 80.0

        mock_get.return_value = _mock_open_meteo_response(
            200,
            _sample_hourly_payload(
                start_utc=start_utc,
                hours=hours,
                overrides={'wind_speed_10m': wind_speeds, 'wind_gusts_10m': wind_gusts},
            ),
        )

        resp = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': self.checkpoints,
                'horizon_hours': 48,
                'reference_datetime': '2026-12-17T06:00:00-06:00',
                'selected_hour_offset': 12,
                'load_profile': 'HIGH_PROFILE_CARGO',
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['route_id'], 'route_1')
        self.assertEqual(data['load_profile'], 'HIGH_PROFILE_CARGO')
        self.assertEqual(data['horizon_hours'], 48)
        self.assertEqual(data['selected_hour_offset'], 12)
        self.assertEqual(data['selected_forecast_time'], '2026-12-17T18:00:00-06:00')
        self.assertEqual(len(data['available_hours']), 49)
        self.assertEqual(data['data_availability']['available_slots'], 98)

        cp1_h0 = data['checkpoints'][0]['hourly_forecasts'][0]
        cp1_h12 = data['checkpoints'][0]['hourly_forecasts'][12]
        self.assertEqual(cp1_h0['risk_assessment']['risk_level'], 'LOW')
        self.assertGreater(
            cp1_h12['risk_assessment']['overall_risk_score'],
            cp1_h0['risk_assessment']['overall_risk_score'],
        )
        self.assertGreaterEqual(cp1_h12['risk_assessment']['factors']['wind']['score'], 75)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_selected_timestamp_matching_and_missing_hourly_values(self, mock_get):
        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        payload = _sample_hourly_payload(start_utc=start_utc, hours=24)
        # Remove hour +5 from Open-Meteo timeline & null visibility at hour +2
        del payload['hourly']['time'][5]
        for key in (
            'temperature_2m',
            'relative_humidity_2m',
            'wind_speed_10m',
            'wind_gusts_10m',
            'precipitation',
            'rain',
            'snowfall',
            'weather_code',
            'visibility',
        ):
            del payload['hourly'][key][5]
        payload['hourly']['visibility'][2] = None

        mock_get.return_value = _mock_open_meteo_response(200, payload)

        resp = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': [self.checkpoints[0]],
                'horizon_hours': 24,
                'reference_datetime': '2026-12-17T12:00:00+00:00',
                'selected_timestamp': '2026-12-17T14:20:00+00:00',
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data['selected_hour_offset'], 2)
        slots = data['checkpoints'][0]['hourly_forecasts']
        self.assertTrue(slots[2]['weather']['partial_data'])
        self.assertEqual(slots[2]['risk_assessment']['data_status'], 'PARTIAL')
        # Hour 5 was absent in Open-Meteo timeline -> explicitly unavailable & UNKNOWN
        self.assertFalse(slots[5]['weather']['available'])
        self.assertEqual(slots[5]['risk_assessment']['risk_level'], 'UNKNOWN')
        self.assertIn(5, data['data_availability']['missing_hours'])

    @patch('weather.services.open_meteo_service.requests.get')
    def test_forecast_outside_available_range_and_empty_timeline(self, mock_get):
        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        mock_get.return_value = _mock_open_meteo_response(
            200, _sample_hourly_payload(start_utc=start_utc, hours=24)
        )

        oor_resp = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': [self.checkpoints[0]],
                'reference_datetime': '2026-12-25T12:00:00+00:00',
            },
            format='json',
        )
        self.assertEqual(oor_resp.status_code, status.HTTP_200_OK)
        oor_data = oor_resp.json()
        self.assertEqual(oor_data['data_availability']['available_slots'], 0)
        self.assertEqual(
            oor_data['checkpoints'][0]['hourly_forecasts'][0]['risk_assessment']['risk_level'],
            'UNKNOWN',
        )

    @patch('weather.services.open_meteo_service.requests.get')
    def test_open_meteo_network_failure_and_invalid_inputs(self, mock_get):
        mock_get.side_effect = requests.ConnectionError('Network unreachable')
        fail_resp = self.client.post(
            self.url,
            {'route_id': 'route_1', 'checkpoints': self.checkpoints},
            format='json',
        )
        self.assertEqual(fail_resp.status_code, status.HTTP_502_BAD_GATEWAY)

        bad_coords = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': [{'latitude': 120.0, 'longitude': -96.0}],
            },
            format='json',
        )
        self.assertEqual(bad_coords.status_code, status.HTTP_400_BAD_REQUEST)

        bad_hour = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': self.checkpoints,
                'horizon_hours': 24,
                'selected_hour_offset': 36,
            },
            format='json',
        )
        self.assertEqual(bad_hour.status_code, status.HTTP_400_BAD_REQUEST)

        bad_profile = self.client.post(
            self.url,
            {
                'route_id': 'route_1',
                'checkpoints': self.checkpoints,
                'load_profile': 'UNKNOWN_TRUCK',
            },
            format='json',
        )
        self.assertEqual(bad_profile.status_code, status.HTTP_400_BAD_REQUEST)
