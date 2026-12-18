"""Transactional workspace persistence, sanitization, and optimistic version control."""

import hashlib
import json

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from workspace.models import ActiveWorkspace

DEFAULT_MAX_WORKSPACE_BYTES = 2_000_000  # 2.0 MB serialized UTF-8 JSON limit (below Django's 2.5 MiB upload ceiling)

SENSITIVE_KEY_TOKENS = frozenset(
    {
        'password',
        'confirm_password',
        'sessionid',
        'session_id',
        'csrftoken',
        'csrf_token',
        'secret',
        'secret_key',
        'access_token',
        'refresh_token',
        'api_key',
        'database_url',
    }
)


class WorkspaceVersionConflictError(Exception):
    """Raised when a stale save attempts to overwrite a newer server workspace revision."""

    def __init__(self, existing_workspace):
        self.existing_workspace = existing_workspace
        super().__init__(
            f'Workspace version conflict: server is at version {existing_workspace.version}.'
        )


class WorkspacePayloadTooLargeError(Exception):
    """Raised when serialized workspace payload exceeds the configured maximum byte limit."""

    def __init__(self, payload_bytes, max_bytes):
        self.payload_bytes = payload_bytes
        self.max_bytes = max_bytes
        super().__init__(
            f'Workspace payload ({payload_bytes} bytes) exceeds the maximum allowed size ({max_bytes} bytes).'
        )


def get_max_workspace_bytes():
    configured = getattr(
        settings, 'WEATHERROUTE_MAX_WORKSPACE_BYTES', DEFAULT_MAX_WORKSPACE_BYTES
    )
    try:
        parsed = int(configured)
        return parsed if parsed > 0 else DEFAULT_MAX_WORKSPACE_BYTES
    except (TypeError, ValueError):
        return DEFAULT_MAX_WORKSPACE_BYTES


def sanitize_workspace_value(value):
    """Recursively strip any accidental auth/secret/token keys while validating JSON types."""
    if isinstance(value, dict):
        cleaned = {}
        for key, item in value.items():
            key_str = str(key)
            if key_str.lower() in SENSITIVE_KEY_TOKENS:
                continue
            cleaned[key_str] = sanitize_workspace_value(item)
        return cleaned
    if isinstance(value, list):
        return [sanitize_workspace_value(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def compact_workspace_payload(payload):
    """
    Strip large transient 0-48h hourly forecast cache blobs on the server while
    strictly preserving essential route geometry, forecast view settings, and user controls.
    """
    if not isinstance(payload, dict):
        return {}

    cleaned = dict(payload)
    forecast_state = cleaned.get('forecast_state')
    if isinstance(forecast_state, dict):
        fs_copy = dict(forecast_state)
        raw_cache = fs_copy.get('forecastCache')
        if isinstance(raw_cache, dict) and raw_cache:
            fs_copy['forecastCache'] = {}
            cleaned['forecast_state'] = fs_copy
            cleaned.setdefault(
                'compaction_notice',
                'Large transient 0-48h hourly forecast windows were excluded to keep workspace sync compact; route geometry and settings remain preserved.',
            )
    return cleaned


def _clean_text(value, max_len=255, default=''):
    if value is None:
        return default
    if not isinstance(value, str):
        value = str(value)
    return value.strip()[:max_len]


def _serialize_canonical_envelope(envelope):
    return json.dumps(envelope, sort_keys=True, separators=(',', ':'), ensure_ascii=False)


def get_user_workspace(user):
    """Return the authenticated user's ActiveWorkspace instance or None."""
    if not user or not user.is_authenticated:
        return None
    return ActiveWorkspace.objects.filter(user=user).first()


def upsert_user_workspace(user, validated_data, *, base_version=None, force_overwrite=False):
    """Create or update the user's active workspace with optimistic concurrency control.

    Returns (workspace_obj, action) where action is one of:
    'created', 'updated', or 'unchanged'.
    Raises WorkspaceVersionConflictError when base_version mismatches the current DB version
    unless force_overwrite=True is explicitly requested by the user.
    """
    if not user or not user.is_authenticated:
        raise ValidationError('Authentication is required to save workspace state.')

    origin = _clean_text(validated_data.get('origin', ''), 255)
    destination = _clean_text(validated_data.get('destination', ''), 255)
    departure_input = _clean_text(validated_data.get('departure_input', ''), 64)
    load_profile = _clean_text(
        validated_data.get('load_profile', 'STANDARD_TRUCK'), 64, 'STANDARD_TRUCK'
    )
    selected_route_id = _clean_text(validated_data.get('selected_route_id', ''), 64)

    raw_payload = validated_data.get('payload')
    if raw_payload is None:
        raw_payload = {}
    if not isinstance(raw_payload, dict):
        raise ValidationError('Workspace payload must be a JSON object.')

    clean_payload = compact_workspace_payload(sanitize_workspace_value(raw_payload))

    canonical_envelope = {
        'origin': origin,
        'destination': destination,
        'departure_input': departure_input,
        'load_profile': load_profile,
        'selected_route_id': selected_route_id,
        'payload': clean_payload,
    }
    encoded = _serialize_canonical_envelope(canonical_envelope).encode('utf-8')
    payload_bytes = len(encoded)
    max_bytes = get_max_workspace_bytes()

    if payload_bytes > max_bytes:
        raise WorkspacePayloadTooLargeError(payload_bytes, max_bytes)

    content_hash = hashlib.sha256(encoded).hexdigest()

    try:
        with transaction.atomic():
            existing = ActiveWorkspace.objects.select_for_update().filter(user=user).first()

            if existing is None:
                created = ActiveWorkspace.objects.create(
                    user=user,
                    version=1,
                    content_hash=content_hash,
                    origin=origin,
                    destination=destination,
                    departure_input=departure_input,
                    load_profile=load_profile,
                    selected_route_id=selected_route_id,
                    payload=clean_payload,
                    payload_bytes=payload_bytes,
                )
                return created, 'created'

            if not force_overwrite and base_version != existing.version:
                if content_hash == existing.content_hash:
                    return existing, 'unchanged'
                raise WorkspaceVersionConflictError(existing)

            if content_hash == existing.content_hash:
                return existing, 'unchanged'

            existing.version = existing.version + 1
            existing.content_hash = content_hash
            existing.origin = origin
            existing.destination = destination
            existing.departure_input = departure_input
            existing.load_profile = load_profile
            existing.selected_route_id = selected_route_id
            existing.payload = clean_payload
            existing.payload_bytes = payload_bytes
            existing.save(
                update_fields=[
                    'version',
                    'content_hash',
                    'origin',
                    'destination',
                    'departure_input',
                    'load_profile',
                    'selected_route_id',
                    'payload',
                    'payload_bytes',
                    'updated_at',
                ]
            )
            return existing, 'updated'
    except IntegrityError as exc:
        # Handle simultaneous first-time INSERT race cleanly as a version conflict.
        existing = ActiveWorkspace.objects.filter(user=user).first()
        if existing is not None:
            raise WorkspaceVersionConflictError(existing) from exc
        raise


def clear_user_workspace(user):
    """Delete only the authenticated user's active workspace without touching Dispatch History."""
    if not user or not user.is_authenticated:
        return False
    with transaction.atomic():
        deleted_count, _ = ActiveWorkspace.objects.filter(user=user).delete()
    return deleted_count > 0
