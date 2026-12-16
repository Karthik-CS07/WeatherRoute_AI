"""Automated unit and API tests for recommendations (mocked/deterministic)."""

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from recommendations.exceptions import InvalidRouteEvaluationInputError
from recommendations.services.recommendation_engine import evaluate_route_recommendations
from recommendations.services.risk_exposure_calculator import calculate_route_risk_exposure


def _cp(order, dist_miles, risk_level, score):
    return {
        'checkpoint_id': f'checkpoint_{order}',
        'checkpoint_order': order,
        'latitude': 30.0 + order * 0.1,
        'longitude': -96.0,
        'distance_from_origin_miles': dist_miles,
        'estimated_arrival_time': f'2026-12-17T{8 + order:02d}:00:00-06:00',
        'risk_assessment': {
            'overall_risk_score': score,
            'risk_level': risk_level,
            'data_status': 'UNAVAILABLE' if risk_level == 'UNKNOWN' else 'COMPLETE',
        },
    }


def _route(route_id, route_name, distance_miles, duration_minutes, checkpoints):
    return {
        'route_id': route_id,
        'route_name': route_name,
        'distance_miles': distance_miles,
        'duration_minutes': duration_minutes,
        'geometry': {
            'type': 'LineString',
            'coordinates': [[-96.8, 32.78], [-95.36, 29.76]],
        },
        'checkpoints': checkpoints,
    }


class ExposureCalculationTests(TestCase):
    """Tests for segment midpoint exposure distance calculation."""

    def test_exposure_distance_calculations_and_conservation(self):
        # Total = 100 mi, checkpoints at 0, 25, 50, 75, 100:
        # intervals: [0,12.5]=12.5, [12.5,37.5]=25, [37.5,62.5]=25, [62.5,87.5]=25, [87.5,100]=12.5
        checkpoints = [
            _cp(1, 0.0, 'LOW', 10),
            _cp(2, 25.0, 'MODERATE', 35),
            _cp(3, 50.0, 'HIGH', 60),
            _cp(4, 75.0, 'SEVERE', 85),
            _cp(5, 100.0, 'UNKNOWN', None),
        ]
        exp = calculate_route_risk_exposure(checkpoints, 100.0)

        self.assertEqual(exp['low_exposure_miles'], 12.5)
        self.assertEqual(exp['moderate_exposure_miles'], 25.0)
        self.assertEqual(exp['high_exposure_miles'], 25.0)
        self.assertEqual(exp['severe_exposure_miles'], 25.0)
        self.assertEqual(exp['unknown_exposure_miles'], 12.5)
        total = (
            exp['low_exposure_miles']
            + exp['moderate_exposure_miles']
            + exp['high_exposure_miles']
            + exp['severe_exposure_miles']
            + exp['unknown_exposure_miles']
        )
        self.assertEqual(round(total, 2), 100.0)
        self.assertEqual(exp['weather_coverage_percentage'], 87.5)


class RecommendationEngineLogicTests(TestCase):
    """Tests for ranking, priority rules, statuses, tie-breaking, and explanations."""

    def test_comparing_two_routes_prefers_lower_severe_over_shorter_duration(self):
        # Route A is shorter/faster (180 min) but has 25 mi SEVERE; Route B is slower (220 min) with 0 severe.
        r1 = _route(
            'route_1',
            'Route A',
            200.0,
            180.0,
            [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'SEVERE', 88), _cp(3, 200.0, 'LOW', 12)],
        )
        r2 = _route(
            'route_2',
            'Route B',
            220.0,
            220.0,
            [_cp(1, 0.0, 'LOW', 10), _cp(2, 110.0, 'LOW', 15), _cp(3, 220.0, 'LOW', 12)],
        )
        res = evaluate_route_recommendations([r1, r2])

        self.assertEqual(res['recommendation_status'], 'RECOMMENDED')
        self.assertEqual(res['recommended_route_id'], 'route_2')
        self.assertEqual(res['ranked_routes'][0]['route_id'], 'route_2')
        self.assertEqual(res['ranked_routes'][1]['route_id'], 'route_1')
        self.assertIn('Lower severe-risk exposure', res['ranked_routes'][0]['explanation'][0])
        self.assertTrue(
            any('Shorter travel duration' in line or 'severe-risk' in line for line in res['ranked_routes'][1]['explanation'])
        )

    def test_comparing_three_routes_with_high_exposure_priority(self):
        r1 = _route('route_1', 'Route A', 200.0, 200.0, [_cp(1, 0.0, 'HIGH', 60), _cp(2, 200.0, 'HIGH', 62)])
        r2 = _route('route_2', 'Route B', 210.0, 210.0, [_cp(1, 0.0, 'LOW', 15), _cp(2, 210.0, 'LOW', 18)])
        r3 = _route('route_3', 'Route C', 205.0, 205.0, [_cp(1, 0.0, 'LOW', 15), _cp(2, 205.0, 'HIGH', 55)])

        res = evaluate_route_recommendations([r1, r2, r3])
        self.assertEqual(res['routes_evaluated'], 3)
        self.assertEqual([r['route_id'] for r in res['ranked_routes']], ['route_2', 'route_3', 'route_1'])

    def test_only_one_route_available(self):
        r1 = _route('route_1', 'Route A', 150.0, 150.0, [_cp(1, 0.0, 'LOW', 8), _cp(2, 150.0, 'LOW', 12)])
        res = evaluate_route_recommendations([r1])
        self.assertEqual(res['routes_evaluated'], 1)
        self.assertEqual(res['recommendation_status'], 'RECOMMENDED')
        self.assertEqual(res['recommended_route_id'], 'route_1')
        self.assertIn('Only one genuine driving route', res['ranked_routes'][0]['explanation'][0])

    def test_lower_average_risk_wins_when_exposures_equal(self):
        r1 = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 20), _cp(2, 100.0, 'LOW', 22)])
        r2 = _route('route_2', 'Route B', 100.0, 105.0, [_cp(1, 0.0, 'LOW', 5), _cp(2, 100.0, 'LOW', 8)])
        res = evaluate_route_recommendations([r1, r2])
        self.assertEqual(res['recommended_route_id'], 'route_2')

    def test_shorter_duration_wins_when_risk_metrics_equal(self):
        r1 = _route('route_1', 'Route A', 100.0, 130.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'LOW', 10)])
        r2 = _route('route_2', 'Route B', 105.0, 110.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 105.0, 'LOW', 10)])
        res = evaluate_route_recommendations([r1, r2])
        self.assertEqual(res['recommended_route_id'], 'route_2')

    def test_severe_exposure_prevents_recommended_status(self):
        r1 = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'SEVERE', 82), _cp(2, 100.0, 'LOW', 10)])
        r2 = _route('route_2', 'Route B', 100.0, 110.0, [_cp(1, 0.0, 'SEVERE', 85), _cp(2, 100.0, 'SEVERE', 90)])
        res = evaluate_route_recommendations([r1, r2])
        self.assertNotEqual(res['recommendation_status'], 'RECOMMENDED')
        self.assertEqual(res['recommendation_status'], 'CONDITIONAL')
        self.assertEqual(res['recommended_route_id'], 'route_1')

    def test_all_routes_insufficient_weather_data_returns_no_recommendation(self):
        r1 = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'UNKNOWN', None), _cp(2, 100.0, 'UNKNOWN', None)])
        r2 = _route('route_2', 'Route B', 120.0, 120.0, [_cp(1, 0.0, 'UNKNOWN', None), _cp(2, 120.0, 'UNKNOWN', None)])
        res = evaluate_route_recommendations([r1, r2])
        self.assertEqual(res['recommendation_status'], 'NO_RECOMMENDATION')
        self.assertIsNone(res['recommended_route_id'])

    def test_unknown_weather_exposure_comparison_and_incomplete_info(self):
        # Route A: 75% known (25 mi unknown) -> CONDITIONAL (below 80% recommended coverage)
        r1 = _route(
            'route_1',
            'Route A',
            100.0,
            100.0,
            [_cp(1, 0.0, 'LOW', 10), _cp(2, 50.0, 'LOW', 10), _cp(3, 100.0, 'UNKNOWN', None)],
        )
        # Route B: 100% known -> RECOMMENDED and preferred over Route A
        r2 = _route(
            'route_2',
            'Route B',
            100.0,
            105.0,
            [_cp(1, 0.0, 'LOW', 10), _cp(2, 50.0, 'LOW', 10), _cp(3, 100.0, 'LOW', 10)],
        )
        res = evaluate_route_recommendations([r1, r2])
        self.assertEqual(res['recommended_route_id'], 'route_2')
        self.assertEqual(res['recommendation_status'], 'RECOMMENDED')
        self.assertEqual(res['ranked_routes'][1]['recommendation_status'], 'CONDITIONAL')
        self.assertGreater(res['ranked_routes'][1]['unknown_exposure_miles'], 0)

    def test_equal_route_scores_deterministic_tie_breaking_and_consistency(self):
        r2 = _route('route_2', 'Route B', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'LOW', 10)])
        r1 = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'LOW', 10)])
        first = evaluate_route_recommendations([r2, r1])
        second = evaluate_route_recommendations([r2, r1])
        self.assertEqual(first, second)
        self.assertEqual([r['route_id'] for r in first['ranked_routes']], ['route_1', 'route_2'])

    def test_validation_errors_raised_for_bad_inputs(self):
        with self.assertRaises(InvalidRouteEvaluationInputError):
            evaluate_route_recommendations([])

        r_ok = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'LOW', 10)])
        with self.assertRaises(InvalidRouteEvaluationInputError):
            evaluate_route_recommendations([r_ok, r_ok])


class RecommendationApiEndpointTests(TestCase):
    """API tests for POST /api/recommendations/evaluate/."""

    def setUp(self):
        self.client = APIClient()
        self.url = '/api/recommendations/evaluate/'

    def test_no_routes_available_returns_400(self):
        resp = self.client.post(self.url, {'routes': []}, format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_route_ids_returns_400(self):
        r1 = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 100.0, 'LOW', 10)])
        resp = self.client.post(self.url, {'routes': [r1, r1]}, format='json')
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp.json()['error_code'], 'duplicate_route_id')

    def test_missing_risk_assessments_and_invalid_route_data_return_400(self):
        no_cp = _route('route_1', 'Route A', 100.0, 100.0, [])
        resp1 = self.client.post(self.url, {'routes': [no_cp]}, format='json')
        self.assertEqual(resp1.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp1.json()['error_code'], 'missing_risk_assessments')

        bad_geom = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 0.0, 'LOW', 10)])
        bad_geom['geometry'] = {'type': 'Point', 'coordinates': [-96.0, 32.0]}
        resp2 = self.client.post(self.url, {'routes': [bad_geom]}, format='json')
        self.assertEqual(resp2.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp2.json()['error_code'], 'missing_route_geometry')

        bad_order = _route('route_1', 'Route A', 100.0, 100.0, [_cp(1, 60.0, 'LOW', 10), _cp(2, 20.0, 'LOW', 10)])
        resp3 = self.client.post(self.url, {'routes': [bad_order]}, format='json')
        self.assertEqual(resp3.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(resp3.json()['error_code'], 'inconsistent_checkpoint_ordering')

    def test_evaluate_endpoint_success(self):
        r1 = _route('route_1', 'Route A', 240.0, 218.0, [_cp(1, 0.0, 'LOW', 10), _cp(2, 240.0, 'LOW', 14)])
        r2 = _route('route_2', 'Route B', 265.0, 260.0, [_cp(1, 0.0, 'MODERATE', 32), _cp(2, 265.0, 'LOW', 18)])

        resp = self.client.post(
            self.url,
            {'load_profile': 'HIGH_PROFILE_CARGO', 'routes': [r1, r2]},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        data = resp.json()
        self.assertEqual(data['status'], 'success')
        self.assertEqual(data['recommendation_status'], 'RECOMMENDED')
        self.assertEqual(data['recommended_route_id'], 'route_1')
        self.assertEqual(data['routes_evaluated'], 2)
        self.assertEqual(data['load_profile'], 'HIGH_PROFILE_CARGO')
        self.assertEqual(len(data['ranked_routes']), 2)
