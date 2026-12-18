"""Automated unit and API tests for the weather application (mocked Open-Meteo)."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import requests
from django.core.cache import cache
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from weather.exceptions import InvalidCoordinatesError
from weather.services.confidence_service import (
    assess_checkpoint_confidence,
    assess_route_weather_confidence,
)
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


def _batch_open_meteo_side_effect(payload, status_code=200):
    def _side_effect(url, params=None, timeout=None):
        raw_lat = (params or {}).get('latitude')
        if isinstance(raw_lat, str) and ',' in raw_lat:
            count = len([x for x in raw_lat.split(',') if x.strip()])
            return _mock_open_meteo_response(status_code, [deepcopy(payload) for _ in range(count)])
        return _mock_open_meteo_response(status_code, payload)

    return _side_effect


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
        mock_get.side_effect = _batch_open_meteo_side_effect(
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
        mock_get.side_effect = _batch_open_meteo_side_effect(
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

        mock_get.side_effect = _batch_open_meteo_side_effect(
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


class WeatherDataConfidenceTests(TestCase):
    """Phase 11 tests for Weather Data Confidence Engine & API."""

    def setUp(self):
        self.client = APIClient()
        self.confidence_url = '/api/weather/data-confidence/'
        self.ref_time = datetime(2026, 12, 17, 14, 0, tzinfo=timezone.utc)

    def _full_weather(self, **overrides):
        base = {
            'available': True,
            'forecast_time': '2026-12-17T14:00:00+00:00',
            'fetched_at': '2026-12-17T13:30:00+00:00',
            'data_source': 'Open-Meteo Forecast API',
            'temperature_c': 16.0,
            'humidity_percent': 60.0,
            'wind_speed_kmh': 12.0,
            'wind_gusts_kmh': 20.0,
            'precipitation_mm': 0.0,
            'rain_mm': 0.0,
            'snowfall_cm': 0.0,
            'weather_code': 1,
            'visibility_m': 16000.0,
        }
        base.update(overrides)
        return base

    def test_high_moderate_low_and_unavailable_confidence_bands(self):
        high_cp = {
            'checkpoint_id': 'cp_high',
            'checkpoint_order': 1,
            'latitude': 32.77,
            'longitude': -96.79,
            'estimated_arrival_time': '2026-12-17T14:10:00+00:00',
            'weather': self._full_weather(),
        }
        high_res = assess_checkpoint_confidence(high_cp, reference_time=self.ref_time)
        self.assertEqual(high_res['confidence_level'], 'HIGH')
        self.assertGreaterEqual(high_res['confidence_score'], 80)

        moderate_cp = {
            'checkpoint_id': 'cp_mod',
            'checkpoint_order': 2,
            'latitude': 31.50,
            'longitude': -96.10,
            'estimated_arrival_time': '2026-12-17T15:30:00+00:00',  # 90m offset
            'weather': self._full_weather(
                wind_gusts_kmh=None,
                visibility_m=None,
                fetched_at='2026-12-17T06:00:00+00:00',  # 8h aging
            ),
        }
        mod_res = assess_checkpoint_confidence(moderate_cp, reference_time=self.ref_time)
        self.assertEqual(mod_res['confidence_level'], 'MODERATE')
        self.assertTrue(50 <= mod_res['confidence_score'] <= 79)

        low_cp = {
            'checkpoint_id': 'cp_low',
            'checkpoint_order': 3,
            'latitude': 30.50,
            'longitude': -95.70,
            'estimated_arrival_time': '2026-12-17T17:30:00+00:00',  # > 3h mismatch
            'weather': self._full_weather(
                wind_gusts_kmh=None,
                precipitation_mm=None,
                rain_mm=None,
                snowfall_cm=None,
                visibility_m=None,
                fetched_at='2026-12-15T10:00:00+00:00',  # > 48h very stale
            ),
        }
        low_res = assess_checkpoint_confidence(low_cp, reference_time=self.ref_time)
        self.assertEqual(low_res['confidence_level'], 'LOW')
        self.assertTrue(1 <= low_res['confidence_score'] <= 49)

        unavail_cp = {
            'checkpoint_id': 'cp_none',
            'checkpoint_order': 4,
            'latitude': 29.76,
            'longitude': -95.36,
            'weather': {'available': False, 'unavailable_reason': 'Outside forecast horizon.'},
        }
        unavail_res = assess_checkpoint_confidence(unavail_cp, reference_time=self.ref_time)
        self.assertEqual(unavail_res['confidence_level'], 'UNAVAILABLE')
        self.assertIsNone(unavail_res['confidence_score'])
        self.assertFalse(unavail_res['usable'])

    def test_stale_vs_missing_timestamps_and_unknown_age_handling(self):
        # Missing fetched_at -> freshness is UNKNOWN (never assumed fresh)
        unknown_age_cp = {
            'checkpoint_id': 'cp_no_age',
            'checkpoint_order': 1,
            'latitude': 32.77,
            'longitude': -96.79,
            'estimated_arrival_time': '2026-12-17T14:00:00+00:00',
            'weather': self._full_weather(fetched_at=None),
        }
        unknown_age_res = assess_checkpoint_confidence(
            unknown_age_cp, reference_time=self.ref_time
        )
        self.assertEqual(unknown_age_res['components']['freshness']['status'], 'UNKNOWN')
        self.assertIsNone(unknown_age_res['components']['freshness']['score'])

        # Missing forecast_time -> alignment cannot be verified and confidence drops
        missing_ts_cp = {
            'checkpoint_id': 'cp_no_fc_time',
            'checkpoint_order': 2,
            'latitude': 32.77,
            'longitude': -96.79,
            'estimated_arrival_time': '2026-12-17T14:00:00+00:00',
            'weather': self._full_weather(forecast_time=None, fetched_at=None),
        }
        missing_ts_res = assess_checkpoint_confidence(
            missing_ts_cp, reference_time=self.ref_time
        )
        self.assertEqual(
            missing_ts_res['components']['time_alignment']['status'], 'MISSING_TIMESTAMP'
        )
        self.assertEqual(missing_ts_res['confidence_level'], 'LOW')

        # Stale forecast is distinct from UNAVAILABLE missing forecast
        stale_cp = {
            'checkpoint_id': 'cp_stale',
            'checkpoint_order': 3,
            'latitude': 32.77,
            'longitude': -96.79,
            'estimated_arrival_time': '2026-12-17T14:00:00+00:00',
            'weather': self._full_weather(fetched_at='2026-12-16T00:00:00+00:00'),
        }
        stale_res = assess_checkpoint_confidence(stale_cp, reference_time=self.ref_time)
        self.assertTrue(stale_res['usable'])
        self.assertTrue(stale_res['components']['freshness']['stale'])
        self.assertEqual(stale_res['components']['freshness']['status'], 'STALE')

    def test_confidence_independent_of_risk_severity_and_api_validation(self):
        severe_storm_high_conf = {
            'checkpoint_id': 'cp_storm',
            'checkpoint_order': 1,
            'latitude': 32.77,
            'longitude': -96.79,
            'estimated_arrival_time': '2026-12-17T14:00:00+00:00',
            'weather': self._full_weather(
                wind_speed_kmh=90.0,
                wind_gusts_kmh=115.0,
                precipitation_mm=28.0,
                rain_mm=28.0,
                visibility_m=300.0,
            ),
        }
        report = assess_route_weather_confidence(
            route_id='route_storm',
            checkpoints=[severe_storm_high_conf],
            reference_time=self.ref_time,
        )
        self.assertEqual(report['overall_confidence_level'], 'HIGH')
        self.assertGreaterEqual(report['overall_confidence_score'], 80)

        api_resp = self.client.post(
            self.confidence_url,
            {
                'route_id': 'route_storm',
                'reference_datetime': self.ref_time.isoformat(),
                'checkpoints': [severe_storm_high_conf],
            },
            format='json',
        )
        self.assertEqual(api_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(api_resp.json()['overall_confidence_level'], 'HIGH')

        bad_coord_resp = self.client.post(
            self.confidence_url,
            {
                'route_id': 'route_storm',
                'checkpoints': [
                    {
                        'checkpoint_id': 'cp_bad',
                        'latitude': 99.0,
                        'longitude': -96.0,
                        'weather': self._full_weather(),
                    }
                ],
            },
            format='json',
        )
        self.assertEqual(bad_coord_resp.status_code, status.HTTP_400_BAD_REQUEST)


class BatchWeatherFetchingAndResilienceTests(TestCase):
    """Phase 16 tests for Open-Meteo coordinate batching, stale fallback, cooldown, and confidence impact."""

    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def test_empty_coordinate_list_makes_zero_http_calls(self):
        from weather.services.open_meteo_service import fetch_hourly_forecasts_batch

        with patch('weather.services.open_meteo_service.requests.get') as mock_get:
            result = fetch_hourly_forecasts_batch([])
        self.assertEqual(result, {})
        mock_get.assert_not_called()

    @patch('weather.services.open_meteo_service.requests.get')
    def test_deduplication_chunking_partial_cache_hit_and_coordinate_mapping(self, mock_get):
        from django.test import override_settings
        from weather.services.open_meteo_service import (
            fetch_hourly_forecasts_batch,
            quantize_coordinate,
        )

        # Two near-duplicate points within ~110m share one quantized bucket + 6 distinct coords = 7 unique
        coords = [
            (32.77671, -96.79701),
            (32.77674, -96.79704),
            (32.500, -96.500),
            (32.200, -96.200),
            (31.900, -95.900),
            (31.600, -95.600),
            (31.300, -95.400),
            (31.000, -95.200),
        ]

        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)

        def _chunk_responder(url, params=None, timeout=None):
            raw_lat = params['latitude']
            lats = (
                [float(x) for x in raw_lat.split(',')]
                if isinstance(raw_lat, str)
                else [float(raw_lat)]
            )
            payloads = []
            for lat_val in lats:
                temp_marker = round(lat_val * 10.0, 2)
                payloads.append(
                    _sample_hourly_payload(
                        start_utc=start_utc,
                        hours=12,
                        overrides={'temperature_2m': [temp_marker] * 12},
                    )
                )
            return _mock_open_meteo_response(200, payloads if len(payloads) > 1 else payloads[0])

        mock_get.side_effect = _chunk_responder

        # Chunk size 3 -> 7 unique coords fetched in 3 HTTP requests [3, 3, 1]
        with override_settings(OPEN_METEO_BATCH_SIZE=3):
            res1 = fetch_hourly_forecasts_batch(coords)

        self.assertEqual(mock_get.call_count, 3)
        self.assertEqual(len(res1), 7)
        for lat, lon in coords:
            qkey = quantize_coordinate(lat, lon)
            self.assertAlmostEqual(
                res1[qkey]['hourly']['temperature_2m'][0],
                round(round(lat, 6) * 10.0, 2),
                delta=0.05,
            )

        # Adding 1 new coord triggers only 1 HTTP call for the single uncached coordinate
        mock_get.reset_mock()
        with override_settings(OPEN_METEO_BATCH_SIZE=25):
            res2 = fetch_hourly_forecasts_batch(coords + [(30.500, -95.000)])
        self.assertEqual(mock_get.call_count, 1)
        sent_params = mock_get.call_args.kwargs['params']
        self.assertEqual(sent_params['latitude'], 30.5)
        self.assertEqual(len(res2), 8)

        # Subsequent call for all 8 makes 0 HTTP requests
        mock_get.reset_mock()
        res3 = fetch_hourly_forecasts_batch(coords + [(30.500, -95.000)])
        self.assertEqual(mock_get.call_count, 0)
        self.assertEqual(len(res3), 8)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_malformed_batch_length_mismatch_never_falls_back_one_by_one(self, mock_get):
        from weather.exceptions import MalformedWeatherResponseError
        from weather.services.open_meteo_service import fetch_hourly_forecasts_batch

        # 3 coords requested, upstream returns only 2 payloads
        mock_get.return_value = _mock_open_meteo_response(
            200, [_sample_hourly_payload(), _sample_hourly_payload()]
        )
        with self.assertRaises(MalformedWeatherResponseError):
            fetch_hourly_forecasts_batch([(32.78, -96.80), (31.50, -96.00), (29.76, -95.36)])

        self.assertEqual(mock_get.call_count, 1)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_rate_limit_serves_explicit_stale_fallback_sets_cooldown_and_reduces_confidence(
        self, mock_get
    ):
        from weather.exceptions import WeatherRateLimitError
        from weather.services.open_meteo_service import (
            _build_cache_key,
            fetch_hourly_forecast,
            fetch_hourly_forecasts_batch,
        )

        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        mock_get.return_value = _mock_open_meteo_response(
            200, _sample_hourly_payload(start_utc=start_utc, hours=24)
        )
        fresh = fetch_hourly_forecast(32.78, -96.80)
        self.assertFalse(fresh['weatherroute_meta']['is_stale_fallback'])

        # Simulate fresh TTL expiration while bounded stale entry remains cached
        cache.delete(_build_cache_key(32.78, -96.80))
        mock_get.reset_mock()
        mock_get.return_value = _mock_open_meteo_response(429, {'error': True, 'reason': 'limit'})

        stale = fetch_hourly_forecast(32.78, -96.80)
        self.assertEqual(mock_get.call_count, 1)
        self.assertTrue(stale['weatherroute_meta']['is_stale_fallback'])
        self.assertIn('Stale Fallback Cache', stale['weatherroute_meta']['data_source'])

        # Confidence engine must flag stale fallback and score lower than fresh
        arrival_dt = datetime(2026, 12, 17, 14, 0, tzinfo=timezone.utc)
        fresh_weather = match_forecast_to_arrival(fresh, arrival_dt)
        stale_weather = match_forecast_to_arrival(stale, arrival_dt)
        self.assertTrue(stale_weather['is_stale_fallback'])

        fresh_conf = assess_checkpoint_confidence(
            {
                'checkpoint_id': 'cp1',
                'checkpoint_order': 1,
                'latitude': 32.78,
                'longitude': -96.80,
                'estimated_arrival_time': arrival_dt.isoformat(),
                'weather': fresh_weather,
            },
            reference_time=arrival_dt,
        )
        stale_conf = assess_checkpoint_confidence(
            {
                'checkpoint_id': 'cp1',
                'checkpoint_order': 1,
                'latitude': 32.78,
                'longitude': -96.80,
                'estimated_arrival_time': arrival_dt.isoformat(),
                'weather': stale_weather,
            },
            reference_time=arrival_dt,
        )
        self.assertEqual(stale_conf['components']['freshness']['status'], 'STALE')
        self.assertTrue(stale_conf['components']['freshness']['is_stale_fallback'])
        self.assertLess(stale_conf['confidence_score'], fresh_conf['confidence_score'])

        # During cooldown, uncached coordinate skips Open-Meteo completely and raises 429 cleanly
        mock_get.reset_mock()
        with self.assertRaises(WeatherRateLimitError):
            fetch_hourly_forecasts_batch([(29.76, -95.36)])
        mock_get.assert_not_called()

    @patch('weather.services.open_meteo_service.requests.get')
    def test_expired_stale_window_is_rejected_and_5xx_timeout_use_bounded_stale(self, mock_get):
        from weather.exceptions import WeatherRateLimitError
        from weather.services.open_meteo_service import (
            _build_cache_key,
            _build_stale_cache_key,
            fetch_hourly_forecast,
        )

        # Store a stale entry older than 6h window (8h old)
        old_ts = (datetime.now(timezone.utc) - timedelta(hours=8)).isoformat()
        expired_payload = _sample_hourly_payload()
        expired_payload['weatherroute_meta'] = {
            'data_source': 'Open-Meteo Forecast API',
            'fetched_at': old_ts,
        }
        cache.set(_build_stale_cache_key(32.78, -96.80), expired_payload, timeout=3600)
        cache.delete(_build_cache_key(32.78, -96.80))

        mock_get.return_value = _mock_open_meteo_response(429, {})
        with self.assertRaises(WeatherRateLimitError):
            fetch_hourly_forecast(32.78, -96.80)

        # Now clear cooldown and verify valid recent stale cache recovers on timeout & 5xx
        cache.clear()
        recent_ts = (datetime.now(timezone.utc) - timedelta(minutes=45)).isoformat()
        valid_payload = _sample_hourly_payload()
        valid_payload['weatherroute_meta'] = {
            'data_source': 'Open-Meteo Forecast API',
            'fetched_at': recent_ts,
        }
        cache.set(_build_stale_cache_key(32.78, -96.80), valid_payload, timeout=3600)

        mock_get.side_effect = requests.Timeout('Open-Meteo timed out')
        timeout_stale = fetch_hourly_forecast(32.78, -96.80)
        self.assertTrue(timeout_stale['weatherroute_meta']['is_stale_fallback'])

        mock_get.side_effect = None
        mock_get.return_value = _mock_open_meteo_response(503, {})
        upstream_stale = fetch_hourly_forecast(32.78, -96.80)
        self.assertTrue(upstream_stale['weatherroute_meta']['is_stale_fallback'])

    @patch('weather.services.open_meteo_service.requests.get')
    def test_route_forecast_endpoint_uses_single_batched_call(self, mock_get):
        start_utc = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
        mock_get.side_effect = _batch_open_meteo_side_effect(
            _sample_hourly_payload(start_utc=start_utc, hours=48)
        )
        checkpoints = [
            {'checkpoint_id': 'cp1', 'checkpoint_order': 1, 'latitude': 32.78, 'longitude': -96.80},
            {'checkpoint_id': 'cp2', 'checkpoint_order': 2, 'latitude': 31.20, 'longitude': -96.10},
            {'checkpoint_id': 'cp3', 'checkpoint_order': 3, 'latitude': 29.76, 'longitude': -95.36},
        ]
        resp = self.client.post(
            '/api/weather/route-forecast/',
            {
                'route_id': 'route_1',
                'checkpoints': checkpoints,
                'horizon_hours': 24,
                'reference_datetime': '2026-12-17T12:00:00+00:00',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_get.call_count, 1)
