"""PostgreSQL-compatible model for per-user active workspace persistence."""

from django.conf import settings
from django.db import models


class ActiveWorkspace(models.Model):
    """Stores a user's active unfinished routing & analysis workspace independently from Dispatch History."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='active_workspace',
    )
    version = models.PositiveIntegerField(default=1)
    content_hash = models.CharField(max_length=64, blank=True, default='', db_index=True)
    origin = models.CharField(max_length=255, blank=True, default='')
    destination = models.CharField(max_length=255, blank=True, default='')
    departure_input = models.CharField(max_length=64, blank=True, default='')
    load_profile = models.CharField(max_length=64, default='STANDARD_TRUCK')
    selected_route_id = models.CharField(max_length=64, blank=True, default='')
    payload = models.JSONField(default=dict)
    payload_bytes = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True, db_index=True)

    class Meta:
        indexes = [
            models.Index(fields=['user', 'version'], name='ws_user_version_idx'),
        ]

    def __str__(self):
        return f'ActiveWorkspace(user={self.user_id}, v={self.version})'
