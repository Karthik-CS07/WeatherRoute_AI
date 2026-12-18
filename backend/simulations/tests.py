"""Automated unit and API tests for simulations (mocked Open-Meteo)."""

from copy import deepcopy
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock, patch

import requests
from django.core.cache import cache
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient


def _mock_om_response(status_code=200, json_data=None):
    resp = Mock()
    resp.status_code = status_code
    resp.json.return_value = json_data
    return resp


def _batch_om_side_effect(payload, status_code=200):
    def _side_effect(url, params=None, timeout=None):
        raw_lat = (params or {}).get('latitude')
        if isinstance(raw_lat, str) and ',' in raw_lat:
            count = len([x for x in raw_lat.split(',') if x.strip()])
            return _mock_om_response(status_code, [deepcopy(payload) for _ in range(count)])
        return _mock_om_response(status_code, payload)

    return _side_effect


def _hourly_forecast(start_utc, hours=24, wind_fn=None, gust_fn=None, rain_fn=None):
    times = [(start_utc + timedelta(hours=i)).strftime('%Y-%m-%dT%H:%M') for i in range(hours)]
    return {
        'latitude': 32.78,
        'longitude': -96.80,
        'hourly': {
            'time': times,
            'temperature_2m': [16.0 for _ in range(hours)],
            'relative_humidity_2m': [60 for _ in range(hours)],
            'wind_speed_10m': [wind_fn(i) if wind_fn else 10.0 for i in range(hours)],
            'wind_gusts_10m': [gust_fn(i) if gust_fn else 18.0 for i in range(hours)],
            'precipitation': [rain_fn(i) if rain_fn else 0.0 for i in range(hours)],
            'rain': [rain_fn(i) if rain_fn else 0.0 for i in range(hours)],
            'snowfall': [0.0 for _ in range(hours)],
            'weather_code': [1 for _ in range(hours)],
            'visibility': [16000.0 for _ in range(hours)],
        },
    }


def _cp(order, dist_miles, weather=None):
    return {
        'checkpoint_id': f'cp{order}',
        'checkpoint_order': order,
        'latitude': 30.0 + order * 0.2,
        'longitude': -96.0,
        'distance_from_origin_miles': dist_miles,
        'estimated_arrival_time': f'2026-12-17T{8 + order - 1:02d}:00:00-06:00',
        'weather': weather
        if weather is not None
        else {
            'available': True,
            'temperature_c': 15.0,
            'humidity_percent': 55.0,
            'wind_speed_kmh': 10.0,
            'wind_gusts_kmh': 18.0,
            'precipitation_mm': 0.0,
            'rain_mm': 0.0,
            'snowfall_cm': 0.0,
            'visibility_m': 16000.0,
            'weather_code': 1,
        },
    }


def _sample_routes():
    return [
        {
            'route_id': 'route_1',
            'route_name': 'Route A',
            'distance_miles': 200.0,
            'duration_seconds': 7200.0,
            'geometry': {
                'type': 'LineString',
                'coordinates': [[-96.80, 32.78], [-95.36, 29.76]],
            },
        },
        {
            'route_id': 'route_2',
            'route_name': 'Route B',
            'distance_miles': 220.0,
            'duration_seconds': 8400.0,
            'geometry': {
                'type': 'LineString',
                'coordinates': [[-96.80, 32.78], [-96.10, 31.10], [-95.36, 29.76]],
            },
        },
    ]


class WhatIfSimulationEndpointTests(TestCase):
    """Comprehensive tests for POST /api/simulations/what-if/."""

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.url = '/api/simulations/what-if/'
        self.routes = _sample_routes()
        self.baseline = {
            'departure_datetime': '2026-12-17T08:00:00-06:00',
            'load_profile': 'STANDARD_TRUCK',
            'checkpoints_by_route': {
                'route_1': [_cp(1, 0.0), _cp(2, 100.0), _cp(3, 200.0)],
                'route_2': [_cp(1, 0.0), _cp(2, 110.0), _cp(3, 220.0)],
            },
        }

    def test_weather_only_simulation_all_checkpoints_and_baseline_immutability(self):
        original_routes = deepcopy(self.routes)
        original_baseline = deepcopy(self.baseline)

        resp = self.client.post(
            self.url,
            {
                'simulation_name': 'High Wind & Heavy Rain',
                'routes': self.routes,
                'baseline_assessments': self.baseline,
                'weather_overrides': {'wind_speed': 65, 'wind_gusts': 85, 'precipitation': 18},
                'apply_to_all_checkpoints': True,
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        # Verify caller objects were never mutated
        self.assertEqual(self.routes, original_routes)
        self.assertEqual(self.baseline, original_baseline)

        data = resp.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['simulation_name'], 'High Wind & Heavy Rain')
        self.assertEqual(data['comparison']['outcome_label'], 'WORSENED')
        self.assertGreater(data['comparison']['risk_score_change'], 0)
        self.assertGreater(data['comparison']['high_exposure_change_miles'], 0)

        sim_cp = data['simulated']['routes'][0]['checkpoints'][0]
        self.assertTrue(sim_cp['is_simulated_override'])
        self.assertEqual(sim_cp['weather_source'], 'SIMULATED_OVERRIDE')
        self.assertEqual(sim_cp['overridden_fields']['wind_speed_kmh']['status'], 'SIMULATED')
        self.assertEqual(sim_cp['overridden_fields']['wind_speed_kmh']['simulated'], 65.0)
        # Baseline stays untouched
        base_cp = data['baseline']['routes'][0]['checkpoints'][0]
        self.assertFalse(base_cp['is_simulated_override'])
        self.assertEqual(base_cp['weather']['wind_speed_kmh'], 10.0)

    def test_load_profile_only_simulation_and_ignores_client_risk_scores(self):
        # Supply a fake client risk score inside baseline checkpoint; backend must ignore it
        tampered_baseline = deepcopy(self.baseline)
        tampered_baseline['checkpoints_by_route']['route_1'][0]['weather']['wind_speed_kmh'] = 45.0
        tampered_baseline['checkpoints_by_route']['route_1'][0]['weather']['wind_gusts_kmh'] = 65.0
        tampered_baseline['checkpoints_by_route']['route_1'][0]['risk_assessment'] = {
            'overall_risk_score': 99,
            'risk_level': 'SEVERE',
        }

        resp = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': tampered_baseline,
                'load_profile': 'HIGH_PROFILE_CARGO',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        base_score = data['baseline']['routes'][0]['checkpoints'][0]['risk_assessment']['overall_risk_score']
        sim_score = data['simulated']['routes'][0]['checkpoints'][0]['risk_assessment']['overall_risk_score']
        self.assertNotEqual(base_score, 99)
        self.assertGreater(sim_score, base_score)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_departure_delay_only_and_combined_simulation(self, mock_get):
        # Base 08:00-06:00 == 14:00 UTC. +2h delay == 16:00 UTC (index 2).
        start_utc = datetime(2026, 12, 17, 14, 0, tzinfo=timezone.utc)
        payload = _hourly_forecast(
            start_utc=start_utc,
            hours=24,
            wind_fn=lambda h: 12.0 if h < 2 else 35.0,
            gust_fn=lambda h: 18.0 if h < 2 else 55.0,
        )
        mock_get.side_effect = _batch_om_side_effect(payload)

        # Departure delay only
        delay_resp = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': {
                    'departure_datetime': '2026-12-17T08:00:00-06:00',
                    'load_profile': 'STANDARD_TRUCK',
                    'checkpoints_by_route': {'route_1': self.baseline['checkpoints_by_route']['route_1']},
                },
                'departure_delay_hours': 2,
            },
            format='json',
        )
        self.assertEqual(delay_resp.status_code, status.HTTP_200_OK)
        delay_data = delay_resp.json()
        self.assertEqual(delay_data['simulated']['departure_datetime'], '2026-12-17T10:00:00-06:00')
        sim_cp0 = delay_data['simulated']['routes'][0]['checkpoints'][0]
        self.assertEqual(sim_cp0['estimated_arrival_time'], '2026-12-17T10:00:00-06:00')
        self.assertEqual(sim_cp0['weather_source'], 'FORECAST_SHIFTED')

        # Combined: HEAVY_LOAD + wind + precipitation + 2h delay
        combo_resp = self.client.post(
            self.url,
            {
                'simulation_name': 'Combined Heavy Load & Storm Delay',
                'routes': self.routes,
                'baseline_assessments': self.baseline,
                'load_profile': 'HEAVY_LOAD',
                'departure_delay_hours': 2,
                'weather_overrides': {'wind_speed': 60, 'precipitation': 15},
                'apply_to_all_checkpoints': True,
            },
            format='json',
        )
        self.assertEqual(combo_resp.status_code, status.HTTP_200_OK)
        combo_data = combo_resp.json()
        self.assertEqual(combo_data['simulated']['load_profile'], 'HEAVY_LOAD')
        self.assertEqual(
            combo_data['simulated']['routes'][0]['checkpoints'][0]['weather_source'],
            'FORECAST_SHIFTED_AND_SIMULATED',
        )
        self.assertEqual(len(combo_data['comparison']['per_route']), 2)

    def test_selected_checkpoint_override_and_preferred_route_change(self):
        # Override ONLY cp2 on route_1 with extreme storm so route_1 worsens and route_2 becomes preferred!
        resp = self.client.post(
            self.url,
            {
                'simulation_name': 'Route A Midpoint Storm',
                'routes': self.routes,
                'baseline_assessments': {
                    'departure_datetime': '2026-12-17T08:00:00-06:00',
                    'load_profile': 'STANDARD_TRUCK',
                    'checkpoints_by_route': {
                        'route_1': [_cp(1, 0.0), _cp(2, 100.0), _cp(3, 200.0)],
                        'route_2': [
                            {'checkpoint_id': 'r2_cp1', 'checkpoint_order': 1, 'latitude': 32.78, 'longitude': -96.8, 'distance_from_origin_miles': 0.0, 'weather': _cp(1, 0)['weather']},
                            {'checkpoint_id': 'r2_cp2', 'checkpoint_order': 2, 'latitude': 31.1, 'longitude': -96.1, 'distance_from_origin_miles': 110.0, 'weather': _cp(2, 110)['weather']},
                            {'checkpoint_id': 'r2_cp3', 'checkpoint_order': 3, 'latitude': 29.76, 'longitude': -95.36, 'distance_from_origin_miles': 220.0, 'weather': _cp(3, 220)['weather']},
                        ],
                    },
                },
                'weather_overrides': {
                    'wind_speed': 80,
                    'wind_gusts': 105,
                    'precipitation': 25,
                    'rain': 25,
                    'snowfall': 6,
                    'visibility': 300,
                },
                'apply_to_all_checkpoints': False,
                'affected_checkpoint_ids': ['cp2'],
            },
            format='json',
        )

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertTrue(data['comparison']['preferred_route_changed'])
        self.assertEqual(data['comparison']['baseline_preferred_route_id'], 'route_1')
        self.assertEqual(data['comparison']['simulated_preferred_route_id'], 'route_2')

        r1_sim = next(r for r in data['simulated']['routes'] if r['route_id'] == 'route_1')
        self.assertFalse(r1_sim['checkpoints'][0]['is_simulated_override'])
        self.assertTrue(r1_sim['checkpoints'][1]['is_simulated_override'])
        self.assertFalse(r1_sim['checkpoints'][2]['is_simulated_override'])
        # Midpoint interval for cp2 (100 mi out of 200 mi) = [50, 150] = 100.0 severe miles
        r1_ranked = next(r for r in data['simulated']['ranked_routes'] if r['route_id'] == 'route_1')
        self.assertEqual(r1_ranked['severe_exposure_miles'], 100.0)

    def test_missing_weather_fields_and_insufficient_data_no_recommendation(self):
        unknown_weather = {'available': False}
        resp = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': {
                    'checkpoints_by_route': {
                        'route_1': [
                            _cp(1, 0.0, weather=unknown_weather),
                            _cp(2, 100.0, weather=unknown_weather),
                            _cp(3, 200.0, weather=unknown_weather),
                        ]
                    }
                },
                'load_profile': 'HEAVY_LOAD',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data['simulated']['recommendation_status'], 'NO_RECOMMENDATION')
        self.assertIsNone(data['simulated']['recommended_route_id'])
        self.assertEqual(data['comparison']['outcome_label'], 'INSUFFICIENT DATA')

        # Overriding only wind_speed on a single UNKNOWN checkpoint keeps rain/snow/vis UNKNOWN
        partial_resp = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': {
                    'checkpoints_by_route': {
                        'route_1': [
                            _cp(1, 0.0, weather=unknown_weather),
                            _cp(2, 200.0, weather=unknown_weather),
                        ]
                    }
                },
                'weather_overrides': {'wind_speed': 50},
                'apply_to_all_checkpoints': False,
                'affected_checkpoint_ids': ['cp1'],
            },
            format='json',
        )
        self.assertEqual(partial_resp.status_code, status.HTTP_200_OK)
        cp1 = partial_resp.json()['simulated']['routes'][0]['checkpoints'][0]
        self.assertEqual(cp1['risk_assessment']['data_status'], 'PARTIAL')
        self.assertIn('snow', cp1['risk_assessment']['excluded_factors'])

    @patch('weather.services.open_meteo_service.requests.get')
    def test_open_meteo_failure_during_delay_returns_502(self, mock_get):
        mock_get.side_effect = requests.ConnectionError('Open-Meteo unreachable')
        resp = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': {
                    'departure_datetime': '2026-12-17T08:00:00-06:00',
                    'checkpoints_by_route': {'route_1': self.baseline['checkpoints_by_route']['route_1']},
                },
                'departure_delay_hours': 2,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_502_BAD_GATEWAY)

    def test_invalid_overrides_ranges_profiles_and_delays_rejected(self):
        # Invalid override factor name
        bad_key = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': self.baseline,
                'weather_overrides': {'hurricane_level': 5},
            },
            format='json',
        )
        self.assertEqual(bad_key.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid numeric range
        bad_val = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': self.baseline,
                'weather_overrides': {'wind_speed': -25},
            },
            format='json',
        )
        self.assertEqual(bad_val.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid load profile
        bad_profile = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': self.baseline,
                'load_profile': 'ROCKET_TRUCK',
            },
            format='json',
        )
        self.assertEqual(bad_profile.status_code, status.HTTP_400_BAD_REQUEST)

        # Invalid departure delay
        bad_delay = self.client.post(
            self.url,
            {
                'routes': [self.routes[0]],
                'baseline_assessments': self.baseline,
                'departure_delay_hours': 99,
            },
            format='json',
        )
        self.assertEqual(bad_delay.status_code, status.HTTP_400_BAD_REQUEST)

    @patch('weather.services.open_meteo_service.requests.get')
    def test_simulation_delay_prefetches_across_all_routes_in_single_batch(self, mock_get):
        start_utc = datetime(2026, 12, 17, 14, 0, tzinfo=timezone.utc)
        mock_get.side_effect = _batch_om_side_effect(_hourly_forecast(start_utc=start_utc, hours=24))

        resp = self.client.post(
            self.url,
            {
                'routes': self.routes,
                'baseline_assessments': self.baseline,
                'departure_delay_hours': 2,
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_get.call_count, 1)
