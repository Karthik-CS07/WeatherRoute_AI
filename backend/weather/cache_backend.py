"""Resilient cache helpers and safe PostgreSQL-backed weather cache."""

import logging

from django.core.cache.backends.db import DatabaseCache
from django.db import DatabaseError, InterfaceError, OperationalError

logger = logging.getLogger(__name__)

WEATHER_CACHE_TABLE = 'weather_cache_entries'
DEFAULT_WEATHER_CACHE_MAX_ENTRIES = 5000
DEFAULT_WEATHER_CACHE_CULL_FREQUENCY = 4


class SafeDatabaseCache(DatabaseCache):
    """
    PostgreSQL-shared Django DatabaseCache that degrades safely on database errors.

    Cache read/write failures log a warning and fall through rather than crashing
    unrelated API endpoints or request flows.
    """

    _DB_EXCEPTIONS = (DatabaseError, OperationalError, InterfaceError)

    def get(self, key, default=None, version=None):
        try:
            return super().get(key, default=default, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache read skipped due to database error: %s', type(exc).__name__)
            return default

    def set(self, key, value, timeout=None, version=None):
        try:
            super().set(key, value, timeout=timeout, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache write skipped due to database error: %s', type(exc).__name__)

    def add(self, key, value, timeout=None, version=None):
        try:
            return super().add(key, value, timeout=timeout, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache add skipped due to database error: %s', type(exc).__name__)
            return False

    def delete(self, key, version=None):
        try:
            return super().delete(key, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache delete skipped due to database error: %s', type(exc).__name__)
            return False

    def touch(self, key, timeout=None, version=None):
        try:
            return super().touch(key, timeout=timeout, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache touch skipped due to database error: %s', type(exc).__name__)
            return False

    def has_key(self, key, version=None):
        try:
            return super().has_key(key, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache lookup skipped due to database error: %s', type(exc).__name__)
            return False

    def get_many(self, keys, version=None):
        try:
            return super().get_many(keys, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning(
                'Weather cache batch read skipped due to database error: %s',
                type(exc).__name__,
            )
            return {}

    def set_many(self, data, timeout=None, version=None):
        try:
            return super().set_many(data, timeout=timeout, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning(
                'Weather cache batch write skipped due to database error: %s',
                type(exc).__name__,
            )
            return list(data.keys())

    def delete_many(self, keys, version=None):
        try:
            super().delete_many(keys, version=version)
        except self._DB_EXCEPTIONS as exc:
            logger.warning(
                'Weather cache batch delete skipped due to database error: %s',
                type(exc).__name__,
            )

    def clear(self):
        try:
            super().clear()
        except self._DB_EXCEPTIONS as exc:
            logger.warning('Weather cache clear skipped due to database error: %s', type(exc).__name__)


def build_cache_config(databases_config, default_timeout=1800):
    """
    Use shared PostgreSQL DatabaseCache when PostgreSQL is configured, keeping
    lightweight LocMemCache for local SQLite development and tests.
    """
    default_db = (databases_config or {}).get('default', {})
    engine = str(default_db.get('ENGINE') or '')

    if 'postgresql' in engine or 'postgis' in engine:
        return {
            'default': {
                'BACKEND': 'weather.cache_backend.SafeDatabaseCache',
                'LOCATION': WEATHER_CACHE_TABLE,
                'TIMEOUT': default_timeout,
                'OPTIONS': {
                    'MAX_ENTRIES': DEFAULT_WEATHER_CACHE_MAX_ENTRIES,
                    'CULL_FREQUENCY': DEFAULT_WEATHER_CACHE_CULL_FREQUENCY,
                },
            }
        }

    return {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
            'LOCATION': 'weatherroute-local-cache',
            'TIMEOUT': default_timeout,
        }
    }
