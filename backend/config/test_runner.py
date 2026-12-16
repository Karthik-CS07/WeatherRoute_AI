"""Custom Django test runner that cleanly tears down test DBs on pooled PostgreSQL (Neon)."""

from django.db import connections
from django.test.runner import DiscoverRunner


class NeonAwareDiscoverRunner(DiscoverRunner):
    """Terminate idle pooler (PgBouncer) sessions on temporary test DBs during setup/teardown."""

    def setup_databases(self, **kwargs):
        if not self.keepdb:
            for alias in connections:
                conn = connections[alias]
                if conn.vendor == 'postgresql':
                    test_db_name = conn.settings_dict.get('TEST', {}).get('NAME') or (
                        f"test_{conn.settings_dict.get('NAME', '')}"
                    )
                    if test_db_name.startswith('test_'):
                        self._terminate_test_db_sessions(alias, test_db_name)
        return super().setup_databases(**kwargs)

    def teardown_databases(self, old_config, **kwargs):
        if not self.keepdb:
            for connection, old_name, destroy in old_config:
                if destroy and connection.vendor == 'postgresql':
                    test_db_name = connection.settings_dict.get('NAME', '')
                    if test_db_name.startswith('test_') and test_db_name != old_name:
                        connection.close()
                        self._terminate_test_db_sessions(connection.alias, test_db_name)
        return super().teardown_databases(old_config, **kwargs)

    @staticmethod
    def _terminate_test_db_sessions(alias, test_db_name):
        conn = connections[alias]
        original_name = conn.settings_dict['NAME']
        try:
            conn.close()
            # Connect to the postgres maintenance/base db briefly to clear idle pooler sessions
            # holding locks on the temporary test_ database.
            admin_params = conn.get_connection_params()
            admin_params['dbname'] = 'postgres'
            import psycopg2

            admin_conn = psycopg2.connect(**admin_params)
            admin_conn.autocommit = True
            try:
                with admin_conn.cursor() as cursor:
                    cursor.execute(
                        'SELECT pg_terminate_backend(pid) '
                        'FROM pg_stat_activity '
                        'WHERE datname = %s AND pid <> pg_backend_pid()',
                        (test_db_name,),
                    )
            finally:
                admin_conn.close()
        except Exception:
            # Never mask normal Django teardown or expose connection params; fallback to standard teardown.
            pass
        finally:
            conn.settings_dict['NAME'] = original_name
