import { useState } from 'react';

export default function WorkspaceStatusBar({
  workspace,
  onClearRequestStateChange,
}) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (!workspace) {
    return null;
  }

  const {
    restorationStatus,
    restorationNotice,
    restorationError,
    restoredFromServer,
    compactionNotice,
    saveState,
    conflictState,
    isClearing,
    hasWorkspaceContent,
    syncNow,
    clearWorkspace,
    dismissNotice,
    retryRestore,
    resolveConflictKeepServer,
    resolveConflictKeepLocal,
  } = workspace;

  const isLoading = restorationStatus === 'loading';
  const isRestoreError = restorationStatus === 'error';
  const isSaving = saveState?.status === 'saving';
  const isError = saveState?.status === 'error';
  const isSaved = saveState?.status === 'saved';

  const statusBadge = isLoading
    ? {
        cls: 'border-amber-200 bg-amber-50 text-amber-800',
        text: 'Restoring workspace...',
      }
    : isRestoreError
      ? {
          cls: 'border-red-200 bg-red-50 text-red-800',
          text: 'Workspace Restore Failed',
        }
    : isSaving
      ? {
          cls: 'border-blue-200 bg-blue-50 text-blue-800',
          text: 'Saving...',
        }
      : isError
        ? {
            cls: 'border-red-200 bg-red-50 text-red-800',
            text: saveState.pendingLocalSync ? 'Offline Draft Saved Locally' : 'Save Failed',
          }
        : isSaved && saveState.version
          ? {
              cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
              text: `Workspace Saved · v${saveState.version}`,
            }
          : {
              cls: 'border-slate-200 bg-slate-100 text-slate-700',
              text: hasWorkspaceContent ? 'Draft Ready' : 'No Saved Active Workspace',
            };

  const handleConfirmClear = async () => {
    setConfirmClear(false);
    onClearRequestStateChange?.(false);
    await clearWorkspace();
  };

  return (
    <section
      aria-label="Active workspace persistence and recovery"
      className="space-y-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:px-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-semibold uppercase tracking-wide text-slate-600">
            Active Workspace
          </span>
          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center rounded border px-2 py-0.5 font-semibold tabular-nums ${statusBadge.cls}`}
          >
            {statusBadge.text}
          </span>
          {saveState?.lastSavedAt && isSaved && (
            <span className="tabular-nums text-slate-500">
              Last synced {saveState.lastSavedAt}
            </span>
          )}
          {!isLoading && !hasWorkspaceContent && !restorationNotice && (
            <span className="text-slate-500">
              Plan a route or enter trip details to auto-save across browser refreshes.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {saveState?.pendingLocalSync && !conflictState && (
            <button
              type="button"
              onClick={syncNow}
              disabled={isSaving || isLoading}
              className="rounded border border-blue-700 bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {isSaving ? 'Syncing...' : 'Retry Sync'}
            </button>
          )}

          {(hasWorkspaceContent || saveState?.version) && !confirmClear && (
            <button
              type="button"
              onClick={() => {
                setConfirmClear(true);
                onClearRequestStateChange?.(true);
              }}
              disabled={isClearing || isLoading}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Clear Workspace
            </button>
          )}

          {confirmClear && (
            <div className="flex flex-wrap items-center gap-2 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
              <span className="font-medium text-red-900">
                Clear active session? (Dispatch History stays intact)
              </span>
              <button
                type="button"
                onClick={handleConfirmClear}
                disabled={isClearing}
                className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {isClearing ? 'Clearing...' : 'Confirm Clear'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClear(false);
                  onClearRequestStateChange?.(false);
                }}
                disabled={isClearing}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {restorationNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900"
        >
          <span>{restorationNotice}</span>
          <button
            type="button"
            onClick={dismissNotice}
            className="shrink-0 font-semibold text-blue-800 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {restoredFromServer && hasWorkspaceContent && (
        <p className="text-[11px] text-slate-500">
          Restored route geometry and weather snapshots are from your previous saved session. Re-run weather or risk checks for updated live Open-Meteo forecasts.
        </p>
      )}

      {compactionNotice && (
        <div
          role="status"
          className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900"
        >
          {compactionNotice}
        </div>
      )}

      {isRestoreError && restorationError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
        >
          <span>
            <strong className="font-semibold">Workspace restore failed:</strong> {restorationError}
          </span>
          {retryRestore && (
            <button
              type="button"
              onClick={retryRestore}
              className="rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-100"
            >
              Retry Restore
            </button>
          )}
        </div>
      )}

      {isError && saveState.error && !conflictState && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
        >
          <span>
            <strong className="font-semibold">Workspace sync issue:</strong> {saveState.error}
          </span>
        </div>
      )}

      {conflictState && (
        <div
          role="alert"
          className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
        >
          <p className="font-semibold">
            Workspace Version Conflict (Server v{conflictState.serverWorkspace?.version})
          </p>
          <p>{conflictState.message}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={resolveConflictKeepServer}
              className="rounded border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-800 hover:bg-slate-50"
            >
              Use Server Version
            </button>
            <button
              type="button"
              onClick={resolveConflictKeepLocal}
              className="rounded bg-blue-700 px-3 py-1 font-semibold text-white hover:bg-blue-800"
            >
              Overwrite With Local Draft
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
