"""Create the shared PostgreSQL/Django weather cache table idempotently."""

from django.core.management import call_command
from django.db import migrations
from django.test import override_settings

from weather.cache_backend import WEATHER_CACHE_TABLE


def _create_weather_cache_table(apps, schema_editor):
    connection = schema_editor.connection
    if WEATHER_CACHE_TABLE in connection.introspection.table_names():
        return

    with override_settings(
        CACHES={
            '_weather_cache_migration': {
                'BACKEND': 'weather.cache_backend.SafeDatabaseCache',
                'LOCATION': WEATHER_CACHE_TABLE,
            }
        }
    ):
        call_command(
            'createcachetable',
            WEATHER_CACHE_TABLE,
            database=connection.alias,
            verbosity=0,
        )


def _drop_weather_cache_table(apps, schema_editor):
    quoted = schema_editor.quote_name(WEATHER_CACHE_TABLE)
    schema_editor.execute(f'DROP TABLE IF EXISTS {quoted}')


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.RunPython(
            _create_weather_cache_table,
            reverse_code=_drop_weather_cache_table,
        ),
    ]
