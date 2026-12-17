"""DRF serializers for ActiveWorkspace API validation and output."""

from rest_framework import serializers

from workspace.models import ActiveWorkspace


class ActiveWorkspaceSerializer(serializers.ModelSerializer):
    class Meta:
        model = ActiveWorkspace
        fields = [
            'version',
            'origin',
            'destination',
            'departure_input',
            'load_profile',
            'selected_route_id',
            'payload',
            'payload_bytes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class ActiveWorkspaceUpsertSerializer(serializers.Serializer):
    base_version = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    force_overwrite = serializers.BooleanField(required=False, default=False)
    origin = serializers.CharField(
        required=False, allow_blank=True, max_length=255, default=''
    )
    destination = serializers.CharField(
        required=False, allow_blank=True, max_length=255, default=''
    )
    departure_input = serializers.CharField(
        required=False, allow_blank=True, max_length=64, default=''
    )
    load_profile = serializers.CharField(
        required=False, allow_blank=False, max_length=64, default='STANDARD_TRUCK'
    )
    selected_route_id = serializers.CharField(
        required=False, allow_blank=True, max_length=64, default=''
    )
    payload = serializers.DictField(required=True)
