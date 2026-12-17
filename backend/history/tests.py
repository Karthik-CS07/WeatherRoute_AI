"""Automated security, isolation, pagination, deduplication, and workflow auto-save tests."""

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from history.models import RecommendationHistory, RouteHistory, SimulationHistory
from history.services.history_service import (
    MAX_JSON_PAYLOAD_BYTES,
    save_recommendation_history,
    save_route_history,
    save_simulation_history,
)

User = get_user_model()


def _sample_route(route_id='route_1', name='Route A', dist=240.0, dur_min=215.0):
    return {
        'route_id': route_id,
        'route_name': name,
        'distance_miles': dist,
        'duration_minutes': dur_min,
        'geometry': {
            'type': 'LineString',
            'coordinates': [[-96.797, 32.7767], [-95.3698, 29.7604]],
        },
        'checkpoints': [
            {
                'checkpoint_id': 'checkpoint_1',
                'checkpoint_order': 1,
                'latitude': 32.7767,
                'longitude': -96.797,
                'distance_from_origin_miles': 0.0,
                'estimated_arrival_time': '2026-12-17T08:00:00-06:00',
                'weather': {
                    'available': True,
                    'forecast_time': '2026-12-17T08:00:00-06:00',
                    'fetched_at': '2026-12-17T07:30:00-06:00',
                    'temperature_c': 15.0,
                    'humidity_percent': 60.0,
                    'wind_speed_kmh': 12.0,
                    'wind_gusts_kmh': 20.0,
                    'precipitation_mm': 0.0,
                    'rain_mm': 0.0,
                    'snowfall_cm': 0.0,
                    'weather_code': 1,
                    'visibility_m': 16000.0,
                },
                'risk_assessment': {
                    'overall_risk_score': 8,
                    'risk_level': 'LOW',
                    'data_status': 'COMPLETE',
                    'factors': {},
                },
            },
            {
                'checkpoint_id': 'checkpoint_2',
                'checkpoint_order': 2,
                'latitude': 29.7604,
                'longitude': -95.3698,
                'distance_from_origin_miles': dist,
                'estimated_arrival_time': '2026-12-17T11:35:00-06:00',
                'weather': {
                    'available': True,
                    'forecast_time': '2026-12-17T11:30:00-06:00',
                    'fetched_at': '2026-12-17T07:30:00-06:00',
                    'temperature_c': 18.0,
                    'humidity_percent': 55.0,
                    'wind_speed_kmh': 14.0,
                    'wind_gusts_kmh': 22.0,
                    'precipitation_mm': 0.0,
                    'rain_mm': 0.0,
                    'snowfall_cm': 0.0,
                    'weather_code': 1,
                    'visibility_m': 16000.0,
                },
                'risk_assessment': {
                    'overall_risk_score': 10,
                    'risk_level': 'LOW',
                    'data_status': 'COMPLETE',
                    'factors': {},
                },
            },
        ],
    }


class HistoryIsolationAndPersistenceTests(TestCase):
    """Phase 12 tests for user isolation, pagination, deduplication, and workflow auto-save."""

    def setUp(self):
        self.user_a = User.objects.create_user(
            username='user_alpha',
            email='alpha@example.com',
            password='AlphaPassword!123',
        )
        self.user_b = User.objects.create_user(
            username='user_beta',
            email='beta@example.com',
            password='BetaPassword!123',
        )
        self.anon_client = APIClient()
        self.client_a = APIClient()
        self.client_b = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b.force_authenticate(user=self.user_b)

    def test_unauthenticated_requests_to_history_are_blocked(self):
        for url in (
            '/api/history/summary/',
            '/api/history/routes/',
            '/api/history/recommendations/',
            '/api/history/simulations/',
        ):
            resp = self.anon_client.get(url)
            self.assertEqual(resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_cross_user_isolation_and_unauthorized_deletion_blocked(self):
        route_a = save_route_history(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Houston, Texas',
            distance_miles=241.7,
            duration_minutes=216.0,
            weather_risk_summary={'average_risk_score': 8.0},
        )
        rec_a, _ = save_recommendation_history(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Houston, Texas',
            route_history=route_a,
            evaluation_result={
                'recommendation_status': 'RECOMMENDED',
                'recommended_route_id': 'route_1',
                'routes_evaluated': 1,
                'load_profile': 'STANDARD_TRUCK',
                'ranked_routes': [
                    {
                        'route_id': 'route_1',
                        'route_name': 'Route A',
                        'rank': 1,
                        'recommendation_status': 'RECOMMENDED',
                        'average_risk_score': 8.0,
                        'severe_exposure_miles': 0.0,
                        'high_exposure_miles': 0.0,
                        'explanation': ['Low risk route.'],
                    }
                ],
            },
        )
        sim_a = save_simulation_history(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Houston, Texas',
            route_history_id=route_a.id,
            simulation_result={
                'simulation_name': 'Alpha Wind Test',
                'inputs_summary': {
                    'baseline_load_profile': 'STANDARD_TRUCK',
                    'simulated_load_profile': 'STANDARD_TRUCK',
                    'departure_delay_hours': 0,
                    'weather_overrides': {'wind_speed_kmh': {'label': 'Wind Speed', 'value': 65}},
                },
                'baseline': {'recommended_route_id': 'route_1', 'recommendation_status': 'RECOMMENDED'},
                'simulated': {'recommended_route_id': 'route_1', 'recommendation_status': 'CONDITIONAL'},
                'comparison': {'outcome_label': 'WORSENED', 'risk_score_change': 22.0},
            },
        )

        # User B cannot see User A's records in list or summary
        summary_b = self.client_b.get('/api/history/summary/').json()
        self.assertEqual(summary_b['counts'], {'routes': 0, 'recommendations': 0, 'simulations': 0})

        self.assertEqual(self.client_b.get('/api/history/routes/').json()['count'], 0)
        self.assertEqual(self.client_b.get('/api/history/recommendations/').json()['count'], 0)
        self.assertEqual(self.client_b.get('/api/history/simulations/').json()['count'], 0)

        # User B gets 404 when accessing or deleting User A's IDs, and records remain intact
        self.assertEqual(
            self.client_b.get(f'/api/history/routes/{route_a.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f'/api/history/routes/{route_a.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f'/api/history/recommendations/{rec_a.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f'/api/history/simulations/{sim_a.id}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.get('/api/history/routes/not-an-id/').status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.assertTrue(RouteHistory.objects.filter(id=route_a.id).exists())
        self.assertTrue(RecommendationHistory.objects.filter(id=rec_a.id).exists())
        self.assertTrue(SimulationHistory.objects.filter(id=sim_a.id).exists())

        # User A can inspect and delete their own records cleanly
        detail_a = self.client_a.get(f'/api/history/routes/{route_a.id}/')
        self.assertEqual(detail_a.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_a.json()['record']['origin'], 'Dallas, Texas')

        del_a = self.client_a.delete(f'/api/history/simulations/{sim_a.id}/')
        self.assertEqual(del_a.status_code, status.HTTP_200_OK)
        self.assertFalse(SimulationHistory.objects.filter(id=sim_a.id).exists())

    def test_duplicate_submissions_and_oversized_payloads_handled_safely(self):
        first = save_route_history(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Austin, Texas',
            distance_miles=195.0,
            duration_minutes=180.0,
        )
        second = save_route_history(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Austin, Texas',
            distance_miles=195.0,
            duration_minutes=180.0,
        )
        self.assertEqual(first.id, second.id)
        self.assertEqual(RouteHistory.objects.filter(user=self.user_a).count(), 1)

        with self.assertRaises(ValidationError):
            save_route_history(
                user=self.user_a,
                origin='Dallas, Texas',
                destination='Austin, Texas',
                route_summary={'blob': 'x' * (MAX_JSON_PAYLOAD_BYTES + 100)},
            )

    def test_pagination_across_history_endpoints(self):
        for idx in range(15):
            save_route_history(
                user=self.user_a,
                origin=f'City {idx}',
                destination='Houston, Texas',
                distance_miles=100.0 + idx,
                duration_minutes=90.0 + idx,
            )

        page1 = self.client_a.get('/api/history/routes/?page=1&page_size=10').json()
        page2 = self.client_a.get('/api/history/routes/?page=2&page_size=10').json()
        self.assertEqual(page1['count'], 15)
        self.assertEqual(page1['total_pages'], 2)
        self.assertEqual(len(page1['results']), 10)
        self.assertEqual(len(page2['results']), 5)

    @patch('routing.views.fetch_driving_routes')
    @patch('routing.views.geocode_location')
    def test_completed_workflows_auto_save_history_and_failed_requests_do_not(
        self, mock_geocode, mock_directions
    ):
        mock_geocode.side_effect = [
            {'query': 'Dallas', 'location_name': 'Dallas, Texas', 'latitude': 32.7767, 'longitude': -96.797},
            {'query': 'Houston', 'location_name': 'Houston, Texas', 'latitude': 29.7604, 'longitude': -95.3698},
        ]
        mock_directions.return_value = {
            'routes': [
                {
                    'route_id': 'route_1',
                    'route_name': 'Route A',
                    'distance_miles': 240.0,
                    'distance_meters': 386242.0,
                    'duration_minutes': 215.0,
                    'duration_seconds': 12900.0,
                    'estimated_arrival_time': '2026-12-17T11:35:00-06:00',
                    'geometry': {'type': 'LineString', 'coordinates': [[-96.797, 32.7767], [-95.3698, 29.7604]]},
                }
            ],
            'metadata': {'has_fewer_than_three_routes': True, 'limitation_notice': '1 route.'},
        }

        # Authenticated route generation saves RouteHistory
        route_resp = self.client_a.post(
            '/api/routing/routes/',
            {
                'origin': 'Dallas',
                'destination': 'Houston',
                'departure_datetime': '2026-12-17T08:00:00-06:00',
            },
            format='json',
        )
        self.assertEqual(route_resp.status_code, status.HTTP_200_OK)
        route_hist_id = route_resp.json().get('route_history_id')
        self.assertIsNotNone(route_hist_id)
        self.assertEqual(RouteHistory.objects.filter(user=self.user_a).count(), 1)

        # Authenticated recommendation evaluation updates RouteHistory & creates RecommendationHistory
        rec_resp = self.client_a.post(
            '/api/recommendations/evaluate/',
            {
                'origin': 'Dallas, Texas',
                'destination': 'Houston, Texas',
                'departure_datetime': '2026-12-17T08:00:00-06:00',
                'route_history_id': route_hist_id,
                'load_profile': 'STANDARD_TRUCK',
                'routes': [_sample_route()],
            },
            format='json',
        )
        self.assertEqual(rec_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(RecommendationHistory.objects.filter(user=self.user_a).count(), 1)

        # Authenticated What-If simulation saves SimulationHistory
        sim_resp = self.client_a.post(
            '/api/simulations/what-if/',
            {
                'simulation_name': 'Storm Check',
                'origin': 'Dallas, Texas',
                'destination': 'Houston, Texas',
                'route_history_id': route_hist_id,
                'load_profile': 'HEAVY_LOAD',
                'departure_delay_hours': 0,
                'weather_overrides': {'wind_speed': 70},
                'apply_to_all_checkpoints': True,
                'routes': [_sample_route()],
                'baseline_assessments': {
                    'departure_datetime': '2026-12-17T08:00:00-06:00',
                    'load_profile': 'STANDARD_TRUCK',
                    'checkpoints_by_route': {'route_1': _sample_route()['checkpoints']},
                },
            },
            format='json',
        )
        self.assertEqual(sim_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(SimulationHistory.objects.filter(user=self.user_a).count(), 1)

        # Failed simulation does not save history
        bad_sim = self.client_a.post(
            '/api/simulations/what-if/',
            {'simulation_name': 'Bad', 'routes': []},
            format='json',
        )
        self.assertEqual(bad_sim.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(SimulationHistory.objects.filter(user=self.user_a).count(), 1)

        # Guest/unauthenticated user running What-If simulation never writes to User A or DB
        guest_sim = self.anon_client.post(
            '/api/simulations/what-if/',
            {
                'simulation_name': 'Guest Check',
                'route_history_id': route_hist_id,
                'load_profile': 'HEAVY_LOAD',
                'routes': [_sample_route()],
                'baseline_assessments': {
                    'departure_datetime': '2026-12-17T08:00:00-06:00',
                    'load_profile': 'STANDARD_TRUCK',
                    'checkpoints_by_route': {'route_1': _sample_route()['checkpoints']},
                },
            },
            format='json',
        )
        self.assertEqual(guest_sim.status_code, status.HTTP_200_OK)
        self.assertEqual(SimulationHistory.objects.count(), 1)
