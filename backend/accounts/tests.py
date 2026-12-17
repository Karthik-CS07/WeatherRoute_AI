"""Automated security tests for session authentication, registration, CSRF, and session expiry."""

from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

User = get_user_model()


class AuthenticationSecurityTests(TestCase):
    """Phase 12 tests for registration, password hashing, login/logout, CSRF, and session expiry."""

    def setUp(self):
        self.client = APIClient()
        self.csrf_url = '/api/auth/csrf/'
        self.register_url = '/api/auth/register/'
        self.login_url = '/api/auth/login/'
        self.logout_url = '/api/auth/logout/'
        self.me_url = '/api/auth/me/'

    def test_registration_validation_password_hashing_and_non_admin_role(self):
        # Reject weak/common/mismatched passwords
        bad_resp = self.client.post(
            self.register_url,
            {
                'username': 'dispatcher_1',
                'email': 'invalid-email',
                'password': 'password123',
                'confirm_password': 'different',
            },
            format='json',
        )
        self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('details', bad_resp.json())

        # Valid registration
        ok_resp = self.client.post(
            self.register_url,
            {
                'username': 'dispatcher_1',
                'email': 'Dispatcher1@Example.com',
                'password': 'StrongRoutePassword!92',
                'confirm_password': 'StrongRoutePassword!92',
            },
            format='json',
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_201_CREATED)
        body = ok_resp.json()
        self.assertEqual(body['user']['username'], 'dispatcher_1')
        self.assertEqual(body['user']['email'], 'dispatcher1@example.com')
        self.assertNotIn('password', body['user'])

        user = User.objects.get(username='dispatcher_1')
        self.assertNotEqual(user.password, 'StrongRoutePassword!92')
        self.assertTrue(user.check_password('StrongRoutePassword!92'))
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

        # Duplicate username / email rejected
        dup_resp = self.client.post(
            self.register_url,
            {
                'username': 'DISPATCHER_1',
                'email': 'dispatcher1@example.com',
                'password': 'StrongRoutePassword!92',
                'confirm_password': 'StrongRoutePassword!92',
            },
            format='json',
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_generic_failure_session_persistence_expiry_and_logout(self):
        User.objects.create_user(
            username='driver_sam',
            email='sam@example.com',
            password='SafeTruckingPassword!42',
        )

        # Unauthenticated /me returns 401
        unauth_me = self.client.get(self.me_url)
        self.assertEqual(unauth_me.status_code, status.HTTP_401_UNAUTHORIZED)

        # Wrong password and unknown user must return identical generic message
        bad_pw = self.client.post(
            self.login_url,
            {'username': 'driver_sam', 'password': 'WrongPassword!1'},
            format='json',
        )
        unknown_user = self.client.post(
            self.login_url,
            {'username': 'nobody_here', 'password': 'WrongPassword!1'},
            format='json',
        )
        self.assertEqual(bad_pw.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(unknown_user.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(bad_pw.json()['message'], unknown_user.json()['message'])

        # Valid login issues HttpOnly session cookie and persists across requests
        login_resp = self.client.post(
            self.login_url,
            {'username': 'driver_sam', 'password': 'SafeTruckingPassword!42'},
            format='json',
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(login_resp.json()['authenticated'])
        self.assertIn('sessionid', self.client.cookies)
        self.assertTrue(self.client.cookies['sessionid']['httponly'])

        me_resp = self.client.get(self.me_url)
        self.assertEqual(me_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(me_resp.json()['user']['username'], 'driver_sam')

        # Simulate server-side session expiration / deletion
        Session.objects.all().delete()
        expired_resp = self.client.get(self.me_url)
        self.assertEqual(expired_resp.status_code, status.HTTP_401_UNAUTHORIZED)

        # Re-login and logout cleanly
        self.client.post(
            self.login_url,
            {'username': 'driver_sam', 'password': 'SafeTruckingPassword!42'},
            format='json',
        )
        logout_resp = self.client.post(self.logout_url, {}, format='json')
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        after_logout = self.client.get(self.me_url)
        self.assertEqual(after_logout.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_csrf_protection_enforced_on_authenticated_mutations(self):
        User.objects.create_user(
            username='csrf_user',
            email='csrf@example.com',
            password='CsrfSafePassword!88',
        )
        csrf_client = APIClient(enforce_csrf_checks=True)
        csrf_resp = csrf_client.get(self.csrf_url)
        self.assertEqual(csrf_resp.status_code, status.HTTP_200_OK)
        token = csrf_resp.json()['csrfToken']

        # Missing CSRF header rejected
        no_csrf_login = csrf_client.post(
            self.login_url,
            {'username': 'csrf_user', 'password': 'CsrfSafePassword!88'},
            format='json',
        )
        self.assertEqual(no_csrf_login.status_code, status.HTTP_403_FORBIDDEN)

        # Valid CSRF header accepted
        ok_login = csrf_client.post(
            self.login_url,
            {'username': 'csrf_user', 'password': 'CsrfSafePassword!88'},
            format='json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(ok_login.status_code, status.HTTP_200_OK)

        # Logout without updated CSRF header rejected; with CSRF header accepted
        bad_logout = csrf_client.post(self.logout_url, {}, format='json')
        self.assertEqual(bad_logout.status_code, status.HTTP_403_FORBIDDEN)

        rotated_token = ok_login.json()['csrfToken']
        ok_logout = csrf_client.post(
            self.logout_url,
            {},
            format='json',
            HTTP_X_CSRFTOKEN=rotated_token,
        )
        self.assertEqual(ok_logout.status_code, status.HTTP_200_OK)
