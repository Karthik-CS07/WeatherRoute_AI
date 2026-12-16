"""Automated unit and API tests for risk_engine (all mocked/deterministic)."""

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from risk_engine.configuration import classify_risk_score
from risk_engine.exceptions import InvalidLoadProfileError, InvalidWeatherInputError
from risk_engine.services.load_adjustment import resolve_load_profile
from risk_engine.services.risk_calculator import assess_checkpoint_risk, assess_route_risk
from risk_engine.services.visibility_risk import evaluate_visibility_risk
from risk_engine.services.wind_risk import evaluate_wind_risk


def _complete_weather(**overrides):
    base = {
        'available': True,
        'wind_speed_kmh': 10.0,
        'wind_gusts_kmh': 18.0,
        'rain_mm': 0.0,
        'precipitation_mm': 0.0,
        'snowfall_cm': 0.0,
        'visibility_m': 16000.0,
        'humidity_percent': 55.0,
        'temperature_c': 15.0,
    }
    base.update(overrides)
    return base


class RiskThresholdAndBoundaryTests(TestCase):
    """Tests for risk score boundaries and classifications."""

    def test_risk_score_boundary_values_and_classification(self):
        self.assertEqual(classify_risk_score(0), 'LOW')
        self.assertEqual(classify_risk_score(24), 'LOW')
        self.assertEqual(classify_risk_score(25), 'MODERATE')
        self.assertEqual(classify_risk_score(49), 'MODERATE')
        self.assertEqual(classify_risk_score(50), 'HIGH')
        self.assertEqual(classify_risk_score(74), 'HIGH')
        self.assertEqual(classify_risk_score(75), 'SEVERE')
        self.assertEqual(classify_risk_score(100), 'SEVERE')
        self.assertEqual(classify_risk_score(None), 'UNKNOWN')


class WindAndLoadAdjustmentTests(TestCase):
    """Tests for wind conditions, gusts, and load-sensitive adjustments."""

    def test_low_wind_conditions(self):
        profile = resolve_load_profile('STANDARD_TRUCK')
        result = evaluate_wind_risk({'wind_speed_kmh': 8.0, 'wind_gusts_kmh': 15.0}, profile)
        self.assertTrue(result['available'])
        self.assertEqual(result['risk_level'], 'LOW')
        self.assertLess(result['score'], 25)

    def test_high_wind_conditions(self):
        profile = resolve_load_profile('STANDARD_TRUCK')
        result = evaluate_wind_risk({'wind_speed_kmh': 55.0, 'wind_gusts_kmh': 72.0}, profile)
        self.assertTrue(result['available'])
        self.assertIn(result['risk_level'], ('HIGH', 'SEVERE'))
        self.assertGreaterEqual(result['score'], 50)

    def test_strong_wind_gusts_increase_risk(self):
        profile = resolve_load_profile('STANDARD_TRUCK')
        calm_gusts = evaluate_wind_risk({'wind_speed_kmh': 25.0, 'wind_gusts_kmh': 30.0}, profile)
        strong_gusts = evaluate_wind_risk({'wind_speed_kmh': 25.0, 'wind_gusts_kmh': 90.0}, profile)
        self.assertGreater(strong_gusts['score'], calm_gusts['score'])

    def test_empty_or_light_load_wind_adjustment(self):
        standard = resolve_load_profile('STANDARD_TRUCK')
        light = resolve_load_profile('EMPTY_OR_LIGHT_LOAD')
        heavy = resolve_load_profile('HEAVY_LOAD')
        weather = {'wind_speed_kmh': 35.0, 'wind_gusts_kmh': 55.0}

        std_wind = evaluate_wind_risk(weather, standard)
        light_wind = evaluate_wind_risk(weather, light)
        heavy_wind = evaluate_wind_risk(weather, heavy)

        self.assertGreater(light_wind['score'], std_wind['score'])
        # Heavy load must not automatically receive higher wind blowover risk than standard.
        self.assertLessEqual(heavy_wind['score'], std_wind['score'])

    def test_high_profile_cargo_wind_adjustment(self):
        standard = resolve_load_profile('STANDARD_TRUCK')
        high_profile = resolve_load_profile('HIGH_PROFILE_CARGO')
        weather = {'wind_speed_kmh': 35.0, 'wind_gusts_kmh': 55.0}

        std_wind = evaluate_wind_risk(weather, standard)
        hp_wind = evaluate_wind_risk(weather, high_profile)
        self.assertGreater(hp_wind['score'], std_wind['score'])
        self.assertIn('High-Profile Cargo', hp_wind['explanation'])


class PrecipitationSnowAndVisibilityTests(TestCase):
    """Tests for rain, snowfall, visibility, and missing individual factors."""

    def setUp(self):
        self.profile = resolve_load_profile('STANDARD_TRUCK')

    def test_rain_and_heavy_precipitation_risk(self):
        light = assess_checkpoint_risk(_complete_weather(rain_mm=1.0, precipitation_mm=1.0), self.profile)
        heavy = assess_checkpoint_risk(_complete_weather(rain_mm=18.0, precipitation_mm=20.0), self.profile)

        self.assertEqual(light['factors']['rain']['risk_level'], 'LOW')
        self.assertEqual(heavy['factors']['rain']['risk_level'], 'SEVERE')
        self.assertGreater(heavy['factors']['rain']['score'], light['factors']['rain']['score'])

    def test_snowfall_risk_and_missing_snowfall_data(self):
        zero_snow = assess_checkpoint_risk(_complete_weather(snowfall_cm=0.0), self.profile)
        heavy_snow = assess_checkpoint_risk(_complete_weather(snowfall_cm=4.0), self.profile)
        missing_snow = assess_checkpoint_risk(_complete_weather(snowfall_cm=None), self.profile)

        self.assertEqual(zero_snow['factors']['snow']['score'], 0)
        self.assertEqual(zero_snow['factors']['snow']['risk_level'], 'LOW')
        self.assertGreaterEqual(heavy_snow['factors']['snow']['score'], 75)
        self.assertFalse(missing_snow['factors']['snow']['available'])
        self.assertIsNone(missing_snow['factors']['snow']['score'])
        self.assertEqual(missing_snow['factors']['snow']['risk_level'], 'UNKNOWN')

    def test_low_visibility_and_missing_visibility(self):
        low_vis = evaluate_visibility_risk({'visibility_m': 400.0}, self.profile)
        missing_vis = evaluate_visibility_risk({'visibility_m': None}, self.profile)

        self.assertTrue(low_vis['available'])
        self.assertEqual(low_vis['risk_level'], 'SEVERE')
        self.assertGreaterEqual(low_vis['score'], 80)

        self.assertFalse(missing_vis['available'])
        self.assertIsNone(missing_vis['score'])
        self.assertEqual(missing_vis['risk_level'], 'UNKNOWN')


class CheckpointAggregationAndValidationTests(TestCase):
    """Tests for multi-factor aggregation, weight normalization, missing data, and validation."""

    def setUp(self):
        self.profile = resolve_load_profile('STANDARD_TRUCK')

    def test_multiple_weather_factors_combined(self):
        weather = _complete_weather(
            wind_speed_kmh=50.0,
            wind_gusts_kmh=70.0,
            rain_mm=8.0,
            precipitation_mm=8.0,
            snowfall_cm=1.5,
            visibility_m=1500.0,
        )
        result = assess_checkpoint_risk(weather, self.profile)
        self.assertEqual(result['data_status'], 'COMPLETE')
        self.assertEqual(result['available_factor_count'], 4)
        self.assertEqual(result['excluded_factors'], [])
        self.assertIn(result['risk_level'], ('HIGH', 'SEVERE'))
        self.assertGreaterEqual(result['overall_risk_score'], 50)

    def test_weight_normalization_with_missing_factors(self):
        # Only wind (weight 0.35) and rain (weight 0.30) available -> 0.35+0.30 = 0.65
        weather = _complete_weather(
            wind_speed_kmh=50.0,
            wind_gusts_kmh=65.0,
            rain_mm=7.5,
            precipitation_mm=7.5,
            snowfall_cm=None,
            visibility_m=None,
        )
        result = assess_checkpoint_risk(weather, self.profile)
        self.assertEqual(result['data_status'], 'PARTIAL')
        self.assertEqual(result['available_factor_count'], 2)
        self.assertEqual(result['excluded_factors'], ['snow', 'visibility'])
        self.assertAlmostEqual(
            result['effective_weights']['wind'] + result['effective_weights']['rain'],
            1.0,
            places=3,
        )
        self.assertEqual(result['effective_weights']['snow'], 0.0)
        self.assertEqual(result['effective_weights']['visibility'], 0.0)

    def test_no_available_weather_factors_returns_unknown(self):
        result = assess_checkpoint_risk({'available': False}, self.profile)
        self.assertEqual(result['data_status'], 'UNAVAILABLE')
        self.assertEqual(result['available_factor_count'], 0)
        self.assertIsNone(result['overall_risk_score'])
        self.assertEqual(result['risk_level'], 'UNKNOWN')

    def test_deterministic_results_for_identical_inputs(self):
        weather = _complete_weather(wind_speed_kmh=42.0, wind_gusts_kmh=60.0, rain_mm=4.5, precipitation_mm=4.5)
        first = assess_checkpoint_risk(weather, self.profile)
        second = assess_checkpoint_risk(weather, self.profile)
        self.assertEqual(first, second)

    def test_invalid_weather_inputs_and_invalid_load_profile(self):
        with self.assertRaises(InvalidWeatherInputError):
            assess_checkpoint_risk(_complete_weather(wind_speed_kmh=-5.0), self.profile)
        with self.assertRaises(InvalidWeatherInputError):
            assess_checkpoint_risk(_complete_weather(humidity_percent=120.0), self.profile)
        with self.assertRaises(InvalidWeatherInputError):
            assess_checkpoint_risk(_complete_weather(rain_mm='heavy'), self.profile)
        with self.assertRaises(InvalidLoadProfileError):
            resolve_load_profile('MONSTER_TRUCK')


class RouteSummaryAndApiTests(TestCase):
    """Tests for route-level summary calculations and risk_engine REST API endpoints."""

    def setUp(self):
        self.client = APIClient()
        self.assess_route_url = '/api/risk/assess-route/'
        self.assess_checkpoint_url = '/api/risk/assess-checkpoint/'

    def test_route_level_summary_calculation_and_default_profile(self):
        checkpoints = [
            {
                'checkpoint_id': 'checkpoint_1',
                'checkpoint_order': 1,
                'latitude': 32.78,
                'longitude': -96.80,
                'distance_from_origin_miles': 0.0,
                'estimated_arrival_time': '2026-12-17T08:00:00-06:00',
                'weather': _complete_weather(),  # LOW
            },
            {
                'checkpoint_id': 'checkpoint_2',
                'checkpoint_order': 2,
                'latitude': 31.50,
                'longitude': -96.10,
                'distance_from_origin_miles': 100.0,
                'estimated_arrival_time': '2026-12-17T09:30:00-06:00',
                'weather': _complete_weather(
                    wind_speed_kmh=55.0,
                    wind_gusts_kmh=80.0,
                    rain_mm=10.0,
                    precipitation_mm=10.0,
                    snowfall_cm=1.0,
                    visibility_m=1000.0,
                ),  # HIGH or SEVERE
            },
            {
                'checkpoint_id': 'checkpoint_3',
                'checkpoint_order': 3,
                'latitude': 29.76,
                'longitude': -95.36,
                'distance_from_origin_miles': 240.0,
                'estimated_arrival_time': '2026-12-17T11:30:00-06:00',
                'weather': {'available': False},  # UNKNOWN
            },
        ]

        response = self.client.post(
            self.assess_route_url,
            {
                'route_id': 'route_1',
                'checkpoints': checkpoints,
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['load_profile']['profile_key'], 'STANDARD_TRUCK')
        self.assertTrue(data['load_profile']['is_default'])

        summary = data['route_summary']
        self.assertEqual(summary['total_checkpoints'], 3)
        self.assertEqual(summary['low_risk_count'], 1)
        self.assertEqual(summary['unknown_risk_count'], 1)
        self.assertEqual(summary['available_assessment_count'], 2)
        self.assertEqual(summary['available_assessment_percentage'], 66.7)
        self.assertEqual(summary['highest_risk_checkpoint']['checkpoint_id'], 'checkpoint_2')
        self.assertEqual(summary['highest_risk_score'], summary['highest_risk_checkpoint']['overall_risk_score'])
        self.assertIn('disclaimer', summary)

    def test_api_rejects_invalid_profile_and_invalid_weather(self):
        bad_profile_resp = self.client.post(
            self.assess_route_url,
            {
                'route_id': 'route_1',
                'load_profile': 'INVALID_PROFILE',
                'checkpoints': [{'checkpoint_id': 'checkpoint_1', 'weather': _complete_weather()}],
            },
            format='json',
        )
        self.assertEqual(bad_profile_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(bad_profile_resp.json()['error_code'], 'invalid_load_profile')

        bad_weather_resp = self.client.post(
            self.assess_checkpoint_url,
            {
                'checkpoint_id': 'checkpoint_1',
                'weather': _complete_weather(wind_gusts_kmh=-10.0),
            },
            format='json',
        )
        self.assertEqual(bad_weather_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(bad_weather_resp.json()['error_code'], 'invalid_weather_input')

    def test_assess_checkpoint_endpoint_success(self):
        resp = self.client.post(
            self.assess_checkpoint_url,
            {
                'checkpoint_id': 'checkpoint_7',
                'load_profile': 'HIGH_PROFILE_CARGO',
                'weather': _complete_weather(wind_speed_kmh=40.0, wind_gusts_kmh=65.0),
            },
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data['checkpoint_id'], 'checkpoint_7')
        self.assertEqual(data['risk_assessment']['load_profile'], 'HIGH_PROFILE_CARGO')
        self.assertIsNotNone(data['risk_assessment']['overall_risk_score'])
