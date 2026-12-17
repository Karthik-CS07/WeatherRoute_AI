from django.contrib import admin

from workspace.models import ActiveWorkspace


@admin.register(ActiveWorkspace)
class ActiveWorkspaceAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'version', 'origin', 'destination', 'payload_bytes', 'updated_at')
    list_filter = ('load_profile', 'updated_at')
    search_fields = ('user__username', 'origin', 'destination')
    readonly_fields = ('version', 'content_hash', 'payload_bytes', 'created_at', 'updated_at')
