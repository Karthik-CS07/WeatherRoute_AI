"""Comprehensive tests for Phase 14 Active Workspace persistence, isolation, validation, size limits, and concurrency."""

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from history.models import RecommendationHistory, RouteHistory, SimulationHistory
from workspace.models import ActiveWorkspace

User = get_user_model()


def _sample_workspace_body(
    *,
    base_version=None,
    force_overwrite=False,
    origin='Dallas, Texas',
    destination='Houston, Texas',
    departure_input='2026-12-17T08:00',
    load_profile='STANDARD_TRUCK',
    selected_route_id='route_1',
    hour_offset=6,
    extra=None,
):
    payload = {
        'schema_version': 1,
        'planner_result': {
            'origin': {'location_name': origin, 'latitude': 32.7767, 'longitude': -96.797},
            'destination': {'location_name': destination, 'latitude': 29.7604, 'longitude': -95.3698},
            'route_count': 1,
            'routes': [
                {
                    'route_id': 'route_1',
                    'route_name': 'Route A',
                    'distance_miles': 241.76,
                    'duration_minutes': 210,
                    'geometry': {
                        'type': 'LineString',
                        'coordinates': [[-96.797, 32.7767], [-95.3698, 29.7604]],
                    },
                }
            ],
        },
        'forecast_state': {
            'selectedHourOffset': hour_offset,
            'viewMode': 'exploratory',
            'heatmapEnabled': True,
            'forecastCache': {},
        },
        'simulation_state': {
            'simulationViewActive': False,
            'controls': {'simulationName': 'Storm Test', 'departureDelayHours': 2},
            'data': None,
        },
    }
    if extra:
        payload.update(extra)

    body = {
        'origin': origin,
        'destination': destination,
        'departure_input': departure_input,
        'load_profile': load_profile,
        'selected_route_id': selected_route_id,
        'payload': payload,
    }
    if base_version is not None:
        body['base_version'] = base_version
    if force_overwrite:
        body['force_overwrite'] = True
    return body


class ActiveWorkspaceAPITests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username='ws_user_a',
            email='wsa@example.com',
            password='SafeTruckPassword!2026',
        )
        self.user_b = User.objects.create_user(
            username='ws_user_b',
            email='wsb@example.com',
            password='SafeTruckPassword!2026',
        )
        self.client_a = APIClient()
        self.client_b = APIClient()

    def test_requires_authentication(self):
        anon = APIClient()
        self.assertEqual(anon.get('/api/workspace/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(
            anon.put('/api/workspace/', _sample_workspace_body(), format='json').status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.assertEqual(anon.delete('/api/workspace/').status_code, status.HTTP_401_UNAUTHORIZED)

    def test_create_retrieve_noop_update_and_delete(self):
        self.client_a.force_authenticate(user=self.user_a)

        empty_resp = self.client_a.get('/api/workspace/')
        self.assertEqual(empty_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(empty_resp.json()['exists'])
        self.assertIsNone(empty_resp.json()['workspace'])

        # Create workspace
        create_resp = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=None),
            format='json',
        )
        self.assertEqual(create_resp.status_code, status.HTTP_200_OK)
        data = create_resp.json()
        self.assertEqual(data['action'], 'created')
        self.assertFalse(data['unchanged'])
        self.assertEqual(data['workspace']['version'], 1)
        self.assertEqual(data['workspace']['origin'], 'Dallas, Texas')

        # Identical PUT skips DB version increment
        noop_resp = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1),
            format='json',
        )
        self.assertEqual(noop_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(noop_resp.json()['unchanged'])
        self.assertEqual(noop_resp.json()['workspace']['version'], 1)

        # Meaningful update bumps version
        update_resp = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1, hour_offset=12, load_profile='HEAVY_LOAD'),
            format='json',
        )
        self.assertEqual(update_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(update_resp.json()['action'], 'updated')
        self.assertEqual(update_resp.json()['workspace']['version'], 2)
        self.assertEqual(update_resp.json()['workspace']['load_profile'], 'HEAVY_LOAD')

        # Retrieve
        get_resp = self.client_a.get('/api/workspace/')
        self.assertEqual(get_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(get_resp.json()['exists'])
        self.assertEqual(get_resp.json()['workspace']['version'], 2)

        # Delete
        del_resp = self.client_a.delete('/api/workspace/')
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(del_resp.json()['cleared'])
        self.assertFalse(ActiveWorkspace.objects.filter(user=self.user_a).exists())

    def test_strict_user_isolation(self):
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b.force_authenticate(user=self.user_b)

        self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(origin='Austin, Texas', destination='El Paso, Texas'),
            format='json',
        )

        # User B sees no workspace and cannot overwrite or clear User A's workspace.
        b_get = self.client_b.get('/api/workspace/')
        self.assertEqual(b_get.status_code, status.HTTP_200_OK)
        self.assertFalse(b_get.json()['exists'])

        b_del = self.client_b.delete('/api/workspace/')
        self.assertEqual(b_del.status_code, status.HTTP_200_OK)
        self.assertFalse(b_del.json()['cleared'])
        self.assertTrue(ActiveWorkspace.objects.filter(user=self.user_a).exists())
        self.assertEqual(
            ActiveWorkspace.objects.get(user=self.user_a).origin,
            'Austin, Texas',
        )

    def test_version_conflict_blocks_stale_update_and_allows_explicit_force(self):
        self.client_a.force_authenticate(user=self.user_a)

        r1 = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=None, hour_offset=0),
            format='json',
        )
        self.assertEqual(r1.json()['workspace']['version'], 1)

        r2 = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1, hour_offset=18),
            format='json',
        )
        self.assertEqual(r2.json()['workspace']['version'], 2)

        # Stale delayed save referencing version 1 must be rejected with 409 Conflict
        stale = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1, hour_offset=4),
            format='json',
        )
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        conflict_data = stale.json()
        self.assertEqual(conflict_data['error_code'], 'version_conflict')
        self.assertEqual(conflict_data['current_version'], 2)
        self.assertEqual(
            conflict_data['server_workspace']['payload']['forecast_state']['selectedHourOffset'],
            18,
        )

        # Explicit user resolution with force_overwrite=True succeeds cleanly
        forced = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1, force_overwrite=True, hour_offset=4),
            format='json',
        )
        self.assertEqual(forced.status_code, status.HTTP_200_OK)
        self.assertEqual(forced.json()['workspace']['version'], 3)
        self.assertEqual(
            forced.json()['workspace']['payload']['forecast_state']['selectedHourOffset'],
            4,
        )

    def test_rejects_invalid_and_oversized_payloads_and_strips_sensitive_keys(self):
        self.client_a.force_authenticate(user=self.user_a)

        bad_type = self.client_a.put(
            '/api/workspace/',
            {'payload': ['not', 'a', 'dict']},
            format='json',
        )
        self.assertEqual(bad_type.status_code, status.HTTP_400_BAD_REQUEST)

        # Sensitive keys stripped automatically
        with_secrets = self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(
                extra={
                    'password': 'leaked',
                    'csrf_token': 'abc',
                    'nested': {'sessionid': 'xyz', 'safe_flag': True},
                }
            ),
            format='json',
        )
        self.assertEqual(with_secrets.status_code, status.HTTP_200_OK)
        saved_payload = with_secrets.json()['workspace']['payload']
        self.assertNotIn('password', saved_payload)
        self.assertNotIn('csrf_token', saved_payload)
        self.assertNotIn('sessionid', saved_payload['nested'])
        self.assertTrue(saved_payload['nested']['safe_flag'])

        with override_settings(WEATHERROUTE_MAX_WORKSPACE_BYTES=512):
            oversized = self.client_a.put(
                '/api/workspace/',
                _sample_workspace_body(extra={'blob': 'X' * 1024}),
                format='json',
            )
            self.assertEqual(oversized.status_code, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
            self.assertEqual(oversized.json()['error_code'], 'payload_too_large')

    def test_strips_large_transient_forecast_cache_and_preserves_settings(self):
        self.client_a.force_authenticate(user=self.user_a)

        bloated_forecast_cache = {
            'route_1:HEAVY_LOAD': {
                'route_id': 'route_1',
                'checkpoints': [
                    {
                        'checkpoint_id': f'cp_{i}',
                        'hourly_forecasts': [{'hour_offset': h, 'temp': 20} for h in range(49)],
                    }
                    for i in range(10)
                ],
            }
        }
        body = _sample_workspace_body(
            origin='Chicago, IL',
            destination='Detroit, MI',
            load_profile='HEAVY_LOAD',
            selected_route_id='route_1',
            hour_offset=14,
            extra={
                'forecast_state': {
                    'selectedHourOffset': 14,
                    'viewMode': 'exploratory',
                    'heatmapEnabled': False,
                    'forecastCache': bloated_forecast_cache,
                },
                'ui_selections': {
                    'selectedCheckpointId': 'cp_3',
                    'selectedHotspotId': 'hs_1',
                },
            },
        )
        resp = self.client_a.put('/api/workspace/', body, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)

        saved_ws = resp.json()['workspace']
        self.assertEqual(saved_ws['origin'], 'Chicago, IL')
        self.assertEqual(saved_ws['destination'], 'Detroit, MI')
        self.assertEqual(saved_ws['load_profile'], 'HEAVY_LOAD')
        self.assertEqual(saved_ws['selected_route_id'], 'route_1')
        self.assertEqual(saved_ws['payload']['forecast_state']['selectedHourOffset'], 14)
        self.assertEqual(saved_ws['payload']['forecast_state']['viewMode'], 'exploratory')
        self.assertFalse(saved_ws['payload']['forecast_state']['heatmapEnabled'])
        self.assertEqual(saved_ws['payload']['forecast_state']['forecastCache'], {})
        self.assertEqual(
            saved_ws['payload']['planner_result']['routes'][0]['geometry']['type'],
            'LineString',
        )
        self.assertEqual(saved_ws['payload']['ui_selections']['selectedCheckpointId'], 'cp_3')

    def test_handles_django_request_data_too_big_gracefully_with_413(self):
        self.client_a.force_authenticate(user=self.user_a)

        with override_settings(DATA_UPLOAD_MAX_MEMORY_SIZE=256):
            resp = self.client_a.put(
                '/api/workspace/',
                _sample_workspace_body(extra={'blob': 'Z' * 1024}),
                format='json',
            )
            self.assertEqual(resp.status_code, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE)
            body = resp.json()
            self.assertEqual(body['status'], 'error')
            self.assertEqual(body['error_code'], 'payload_too_large')
            self.assertIn('too large', body['message'].lower())

    def test_backward_compatibility_with_legacy_workspace_payloads(self):
        self.client_a.force_authenticate(user=self.user_a)

        legacy_body = _sample_workspace_body(base_version=None, hour_offset=8)
        legacy_body['payload'].pop('simulation_state', None)
        legacy_body['payload']['legacy_flag'] = True

        resp = self.client_a.put('/api/workspace/', legacy_body, format='json')
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.json()['workspace']['payload']['legacy_flag'])

    def test_workspace_operations_remain_separate_from_dispatch_history(self):
        self.client_a.force_authenticate(user=self.user_a)

        hist_route = RouteHistory.objects.create(
            user=self.user_a,
            origin='Dallas, Texas',
            destination='Houston, Texas',
            load_profile='STANDARD_TRUCK',
        )
        RecommendationHistory.objects.create(
            user=self.user_a,
            route_history=hist_route,
            recommendation_status='RECOMMENDED',
        )
        SimulationHistory.objects.create(
            user=self.user_a,
            route_history=hist_route,
            simulation_name='Saved Sim',
        )

        # Save, update, and clear active workspace multiple times
        self.client_a.put('/api/workspace/', _sample_workspace_body(), format='json')
        self.client_a.put(
            '/api/workspace/',
            _sample_workspace_body(base_version=1, hour_offset=10),
            format='json',
        )
        self.client_a.delete('/api/workspace/')

        # Dispatch history counts remain strictly untouched
        self.assertEqual(RouteHistory.objects.filter(user=self.user_a).count(), 1)
        self.assertEqual(RecommendationHistory.objects.filter(user=self.user_a).count(), 1)
        self.assertEqual(SimulationHistory.objects.filter(user=self.user_a).count(), 1)
