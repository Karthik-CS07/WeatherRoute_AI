"""Authenticated Active Workspace REST endpoints (GET, PUT, DELETE /api/workspace/)."""

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from workspace.serializers import (
    ActiveWorkspaceSerializer,
    ActiveWorkspaceUpsertSerializer,
)
from workspace.services import (
    WorkspaceVersionConflictError,
    clear_user_workspace,
    get_user_workspace,
    upsert_user_workspace,
)


class ActiveWorkspaceView(APIView):
    """Retrieve, save (with version check), or clear the signed-in user's workspace."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        workspace = get_user_workspace(request.user)
        return Response(
            {
                'status': 'success',
                'exists': workspace is not None,
                'workspace': ActiveWorkspaceSerializer(workspace).data if workspace else None,
            },
            status=status.HTTP_200_OK,
        )

    def put(self, request):
        if not isinstance(request.data, dict):
            return Response(
                {
                    'status': 'error',
                    'error_code': 'invalid_payload',
                    'message': 'Workspace request body must be a JSON object.',
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = ActiveWorkspaceUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    'status': 'error',
                    'error_code': 'validation_error',
                    'message': 'Invalid workspace payload.',
                    'details': serializer.errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        validated = serializer.validated_data
        base_version = validated.get('base_version', None)
        force_overwrite = bool(validated.get('force_overwrite', False))

        try:
            workspace, action = upsert_user_workspace(
                request.user,
                validated,
                base_version=base_version,
                force_overwrite=force_overwrite,
            )
        except WorkspaceVersionConflictError as conflict:
            return Response(
                {
                    'status': 'error',
                    'error_code': 'version_conflict',
                    'message': str(conflict),
                    'current_version': conflict.existing_workspace.version,
                    'server_workspace': ActiveWorkspaceSerializer(
                        conflict.existing_workspace
                    ).data,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except DjangoValidationError as exc:
            message = exc.messages[0] if getattr(exc, 'messages', None) else str(exc)
            return Response(
                {
                    'status': 'error',
                    'error_code': 'workspace_validation_error',
                    'message': message,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                'status': 'success',
                'action': action,
                'unchanged': action == 'unchanged',
                'workspace': ActiveWorkspaceSerializer(workspace).data,
            },
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        cleared = clear_user_workspace(request.user)
        return Response(
            {
                'status': 'success',
                'cleared': cleared,
                'message': (
                    'Active workspace cleared. Dispatch History remains intact.'
                    if cleared
                    else 'No active workspace to clear.'
                ),
            },
            status=status.HTTP_200_OK,
        )
