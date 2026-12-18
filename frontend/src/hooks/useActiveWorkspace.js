import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearServerWorkspace,
  fetchWorkspace,
  saveWorkspace,
  subscribeBackendReachable,
} from '../services/api';
import { isTransientHealthError } from '../utils/healthUtils';
import {
  MAX_AUTO_SYNC_RETRIES,
  buildWorkspaceEnvelope,
  classifyWorkspaceSyncError,
  clearLocalWorkspaceBackup,
  compactWorkspaceEnvelope,
  computeWorkspaceFingerprint,
  createWorkspaceRetryController,
  isWorkspaceEnvelopeEmpty,
  readLocalWorkspaceBackup,
  resolveWorkspaceRecovery,
  validateWorkspaceSyncPayload,
  writeLocalWorkspaceBackup,
} from '../utils/workspaceUtils';

const INPUT_DEBOUNCE_MS = 750;
const ACTION_FLUSH_MS = 150;

/**
 * Manages authenticated active workspace auto-save, local offline recovery,
 * single-flight version-safe sync, bounded exponential backoff, permanent-error
 * loop protection, restoration after refresh, and explicit clear.
 */
export function useActiveWorkspace({
  user,
  healthStatus = null,
  planner,
  weather,
  risk,
  recommendations,
  forecast,
  departureAdvisor,
  simulation,
  uiSelections,
  onHydrateUiSelections,
}) {
  const userId = user?.id || null;

  const [restorationStatus, setRestorationStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [restorationNotice, setRestorationNotice] = useState(null);
  const [restorationError, setRestorationError] = useState(null);
  const [restoredFromServer, setRestoredFromServer] = useState(false);
  const [compactionNotice, setCompactionNotice] = useState(null);
  const [restoreTrigger, setRestoreTrigger] = useState(0);

  const [saveState, setSaveState] = useState({
    status: 'idle', // 'idle' | 'saving' | 'saved' | 'error' | 'cleared'
    version: null,
    lastSavedAt: null,
    error: null,
    pendingLocalSync: false,
  });

  const [conflictState, setConflictState] = useState(null);
  const [isClearing, setIsClearing] = useState(false);

  const mountedRef = useRef(true);
  const readyRef = useRef(false);
  const serverVersionRef = useRef(null);
  const syncedFingerprintRef = useRef('');
  const localFingerprintRef = useRef('');
  const structuralKeyRef = useRef('');
  const debounceTimerRef = useRef(null);
  const retryControllerRef = useRef(null);
  if (!retryControllerRef.current) {
    retryControllerRef.current = createWorkspaceRetryController({
      maxRetries: MAX_AUTO_SYNC_RETRIES,
    });
  }
  const prevHealthStatusRef = useRef(healthStatus);
  const inFlightSaveRef = useRef(false);
  const queuedEnvelopeRef = useRef(null);
  const forceNextSaveRef = useRef(false);
  const pendingLocalSyncRef = useRef(false);
  const currentEnvelopeRef = useRef(null);
  const flushSaveRef = useRef(null);
  const conflictRef = useRef(null);
  conflictRef.current = conflictState;

  const clearRetryTimer = useCallback(() => {
    retryControllerRef.current?.clearTimer();
  }, []);

  const applyEnvelopeToHooks = useCallback(
    (envelope) => {
      const p = envelope?.payload || {};
      planner.hydratePlanner({
        origin: envelope?.origin || '',
        destination: envelope?.destination || '',
        departure_input: envelope?.departure_input || '',
        planner_result: p.planner_result || null,
      });
      weather.hydrateWeather({
        weatherByRoute: p.weather_by_route || {},
        selectedRouteId: envelope?.selected_route_id || null,
      });
      risk.hydrateRisk({
        loadProfile: envelope?.load_profile || 'STANDARD_TRUCK',
        riskByRoute: p.risk_by_route || {},
      });
      recommendations.hydrateRecommendations(p.recommendation_data || null);
      forecast.hydrateForecast(p.forecast_state || {});
      departureAdvisor.hydrateDepartureAdvisor(p.departure_advisor || {});
      simulation.hydrateSimulation(
        p.simulation_state || {},
        envelope?.load_profile || 'STANDARD_TRUCK'
      );
      onHydrateUiSelections?.(p.ui_selections || {});
    },
    [
      planner,
      weather,
      risk,
      recommendations,
      forecast,
      departureAdvisor,
      simulation,
      onHydrateUiSelections,
    ]
  );

  const flushSaveEnvelope = useCallback(
    async (envelope, { forceOverwrite = false, manual = false } = {}) => {
      if (!userId || !readyRef.current || !envelope) {
        return null;
      }

      const compacted = compactWorkspaceEnvelope(envelope);
      const fingerprint = computeWorkspaceFingerprint(compacted);
      const retryCtrl = retryControllerRef.current;

      if (!manual && !forceOverwrite && retryCtrl?.isAutoBlocked(fingerprint)) {
        return null;
      }

      if (inFlightSaveRef.current) {
        queuedEnvelopeRef.current = compacted;
        if (forceOverwrite) {
          forceNextSaveRef.current = true;
        }
        return null;
      }

      if (
        !forceOverwrite &&
        fingerprint === syncedFingerprintRef.current &&
        !pendingLocalSyncRef.current
      ) {
        return null;
      }

      // Skip saving completely blank initial state before any workspace row exists.
      if (serverVersionRef.current === null && isWorkspaceEnvelopeEmpty(compacted)) {
        return null;
      }

      const sizeValidation = validateWorkspaceSyncPayload(compacted, {
        baseVersion: serverVersionRef.current,
        forceOverwrite,
      });
      if (!sizeValidation.ok) {
        retryCtrl?.markPermanentFailure(fingerprint);
        pendingLocalSyncRef.current = true;
        writeLocalWorkspaceBackup(userId, {
          baseVersion: serverVersionRef.current,
          pendingSync: true,
          envelope: compacted,
        });
        setSaveState((prev) => {
          if (
            prev.status === 'error' &&
            prev.error === sizeValidation.error &&
            prev.pendingLocalSync
          ) {
            return prev;
          }
          return {
            ...prev,
            status: 'error',
            error: sizeValidation.error,
            pendingLocalSync: true,
          };
        });
        return null;
      }

      retryCtrl?.clearTimer();
      inFlightSaveRef.current = true;
      setSaveState((prev) => {
        if (prev.status === 'saving' && prev.error === null) {
          return prev;
        }
        return {
          ...prev,
          status: 'saving',
          error: null,
        };
      });

      let shouldScheduleTransientRetry = false;

      try {
        const res = await saveWorkspace({
          baseVersion: serverVersionRef.current,
          forceOverwrite,
          origin: compacted.origin,
          destination: compacted.destination,
          departureInput: compacted.departure_input,
          loadProfile: compacted.load_profile,
          selectedRouteId: compacted.selected_route_id,
          payload: compacted.payload,
        });

        if (!mountedRef.current) {
          return res;
        }

        const savedVersion = res?.workspace?.version ?? serverVersionRef.current;
        serverVersionRef.current = savedVersion;
        syncedFingerprintRef.current = fingerprint;
        retryCtrl?.markSuccess();
        pendingLocalSyncRef.current = false;
        setConflictState(null);
        setCompactionNotice(compacted.payload?.compaction_notice || null);

        clearLocalWorkspaceBackup(userId);

        setSaveState({
          status: 'saved',
          version: savedVersion,
          lastSavedAt: new Date().toLocaleTimeString(),
          error: null,
          pendingLocalSync: false,
        });

        return res;
      } catch (err) {
        if (!mountedRef.current) {
          return null;
        }

        const classification = classifyWorkspaceSyncError(err);

        if (classification.isConflict) {
          const serverWorkspace = err.payload.server_workspace || null;
          if (serverWorkspace) {
            serverVersionRef.current = serverWorkspace.version;
          }
          retryCtrl?.markPermanentFailure(fingerprint);
          pendingLocalSyncRef.current = true;
          writeLocalWorkspaceBackup(userId, {
            baseVersion: serverWorkspace?.version ?? serverVersionRef.current,
            pendingSync: true,
            envelope: compacted,
          });
          setConflictState({
            serverWorkspace,
            localEnvelope: compacted,
            message:
              err.message ||
              'Workspace version conflict: another revision was saved on the server.',
          });
          setSaveState((prev) => ({
            ...prev,
            status: 'error',
            error: 'Version conflict detected. Choose which workspace revision to keep.',
            pendingLocalSync: true,
          }));
          return null;
        }

        // Preserve pending changes locally regardless of error type.
        pendingLocalSyncRef.current = true;
        writeLocalWorkspaceBackup(userId, {
          baseVersion: serverVersionRef.current,
          pendingSync: true,
          envelope: compacted,
        });

        const nextError =
          err?.message ||
          'Unable to sync active workspace to server. Changes remain backed up locally.';

        if (classification.category === 'permanent') {
          retryCtrl?.markPermanentFailure(fingerprint);
        } else {
          shouldScheduleTransientRetry = true;
        }

        setSaveState((prev) => {
          if (
            prev.status === 'error' &&
            prev.error === nextError &&
            prev.pendingLocalSync
          ) {
            return prev;
          }
          return {
            ...prev,
            status: 'error',
            error: nextError,
            pendingLocalSync: true,
          };
        });
        return null;
      } finally {
        inFlightSaveRef.current = false;
        const queued = queuedEnvelopeRef.current;
        const queuedForce = forceNextSaveRef.current;
        queuedEnvelopeRef.current = null;
        forceNextSaveRef.current = false;

        if (queued && mountedRef.current && !conflictRef.current) {
          flushSaveRef.current?.(queued, { forceOverwrite: queuedForce });
        } else if (
          shouldScheduleTransientRetry &&
          mountedRef.current &&
          pendingLocalSyncRef.current &&
          !conflictRef.current
        ) {
          retryCtrl?.scheduleTransientRetry(() => {
            if (
              !mountedRef.current ||
              !pendingLocalSyncRef.current ||
              conflictRef.current ||
              inFlightSaveRef.current
            ) {
              return;
            }
            const latestBackup = readLocalWorkspaceBackup(userId);
            const target = latestBackup?.envelope || currentEnvelopeRef.current;
            if (target) {
              flushSaveRef.current?.(target);
            }
          });
        }
      }
    },
    [userId]
  );

  flushSaveRef.current = flushSaveEnvelope;

  // Restore workspace on mount / user switch before enabling auto-save.
  useEffect(() => {
    mountedRef.current = true;
    readyRef.current = false;
    setRestorationStatus('loading');
    setRestorationError(null);
    setConflictState(null);
    setCompactionNotice(null);

    if (!userId) {
      return () => {
        mountedRef.current = false;
      };
    }

    let cancelled = false;

    async function restoreWorkspace() {
      const localBackup = readLocalWorkspaceBackup(userId);
      let serverWorkspace = null;
      let serverFetchError = null;

      try {
        let resp;
        try {
          resp = await fetchWorkspace();
        } catch (firstErr) {
          if (isTransientHealthError(firstErr)) {
            await new Promise((r) => setTimeout(r, 500));
            resp = await fetchWorkspace();
          } else {
            throw firstErr;
          }
        }
        if (resp?.exists && resp?.workspace) {
          serverWorkspace = resp.workspace;
        }
      } catch (err) {
        serverWorkspace = null;
        serverFetchError = err;
      }

      if (cancelled || !mountedRef.current) {
        return;
      }

      if (serverFetchError && !localBackup) {
        setRestorationError(
          serverFetchError?.message ||
            'Unable to reach server to restore your saved active workspace.'
        );
        setRestorationStatus('error');
        return;
      }

      const recovery = resolveWorkspaceRecovery({ serverWorkspace, localBackup });

      if (recovery.source === 'server' && recovery.envelope) {
        applyEnvelopeToHooks(recovery.envelope);
        serverVersionRef.current = serverWorkspace.version;
        const fp = computeWorkspaceFingerprint(recovery.envelope);
        syncedFingerprintRef.current = fp;
        localFingerprintRef.current = fp;
        pendingLocalSyncRef.current = false;
        clearLocalWorkspaceBackup(userId);
        setRestoredFromServer(true);
        setRestorationNotice(recovery.notice);
        setCompactionNotice(recovery.envelope?.payload?.compaction_notice || null);
        setSaveState({
          status: 'saved',
          version: serverWorkspace.version,
          lastSavedAt: serverWorkspace.updated_at
            ? new Date(serverWorkspace.updated_at).toLocaleTimeString()
            : null,
          error: null,
          pendingLocalSync: false,
        });
      } else if (recovery.source === 'local_pending' && recovery.envelope) {
        applyEnvelopeToHooks(recovery.envelope);
        serverVersionRef.current = recovery.baseVersion;
        syncedFingerprintRef.current = '';
        localFingerprintRef.current = computeWorkspaceFingerprint(recovery.envelope);
        pendingLocalSyncRef.current = true;
        setRestoredFromServer(Boolean(serverWorkspace));
        setRestorationNotice(recovery.notice);
        setCompactionNotice(recovery.envelope?.payload?.compaction_notice || null);
        readyRef.current = true;
        setRestorationStatus('ready');
        flushSaveEnvelope(recovery.envelope);
        return;
      } else if (recovery.source === 'conflict') {
        applyEnvelopeToHooks(recovery.serverWorkspace);
        serverVersionRef.current = recovery.serverWorkspace.version;
        const serverFp = computeWorkspaceFingerprint(recovery.serverWorkspace);
        syncedFingerprintRef.current = serverFp;
        localFingerprintRef.current = serverFp;
        pendingLocalSyncRef.current = true;
        setConflictState({
          serverWorkspace: recovery.serverWorkspace,
          localEnvelope: recovery.localBackup.envelope,
          message: recovery.notice,
        });
        setRestorationNotice(recovery.notice);
        setSaveState({
          status: 'error',
          version: recovery.serverWorkspace.version,
          lastSavedAt: null,
          error: 'Sync conflict requires selection.',
          pendingLocalSync: true,
        });
      } else {
        serverVersionRef.current = null;
        syncedFingerprintRef.current = computeWorkspaceFingerprint(
          buildWorkspaceEnvelope({})
        );
        localFingerprintRef.current = syncedFingerprintRef.current;
        pendingLocalSyncRef.current = false;
        setRestoredFromServer(false);
        setRestorationNotice(null);
        setSaveState({
          status: 'idle',
          version: null,
          lastSavedAt: null,
          error: null,
          pendingLocalSync: false,
        });
      }

      readyRef.current = true;
      setRestorationStatus('ready');
    }

    restoreWorkspace();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      clearRetryTimer();
    };
  }, [userId, restoreTrigger, clearRetryTimer]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentEnvelope = useMemo(
    () =>
      buildWorkspaceEnvelope({
        origin: planner.origin,
        destination: planner.destination,
        departureInput: planner.departureInput,
        loadProfile: risk.loadProfile,
        selectedRouteId: weather.selectedRouteId,
        plannerResult: planner.result,
        weatherByRoute: weather.weatherByRoute,
        riskByRoute: risk.riskByRoute,
        recommendationData: recommendations.data,
        forecastState: {
          selectedHourOffset: forecast.selectedHourOffset,
          viewMode: forecast.viewMode,
          heatmapEnabled: forecast.heatmapEnabled,
        },
        departureAdvisorState: {
          data: departureAdvisor.data,
          selectedScenarioId: departureAdvisor.selectedScenarioId,
          scenarioViewActive: departureAdvisor.scenarioViewActive,
        },
        simulationState: {
          data: simulation.data,
          simulationViewActive: simulation.simulationViewActive,
          simulationName: simulation.simulationName,
          simulatedLoadProfile: simulation.simulatedLoadProfile,
          departureDelayHours: simulation.departureDelayHours,
          enabledOverrides: simulation.enabledOverrides,
          overrideValues: simulation.overrideValues,
          applyToAllCheckpoints: simulation.applyToAllCheckpoints,
          affectedCheckpointIds: simulation.affectedCheckpointIds,
        },
        uiSelections: {
          selectedCheckpointId: uiSelections?.selectedCheckpointId || null,
          selectedHotspotId: uiSelections?.selectedHotspotId || null,
        },
      }),
    [
      planner.origin,
      planner.destination,
      planner.departureInput,
      planner.result,
      risk.loadProfile,
      risk.riskByRoute,
      weather.selectedRouteId,
      weather.weatherByRoute,
      recommendations.data,
      forecast.selectedHourOffset,
      forecast.viewMode,
      forecast.heatmapEnabled,
      departureAdvisor.data,
      departureAdvisor.selectedScenarioId,
      departureAdvisor.scenarioViewActive,
      simulation.data,
      simulation.simulationViewActive,
      simulation.simulationName,
      simulation.simulatedLoadProfile,
      simulation.departureDelayHours,
      simulation.enabledOverrides,
      simulation.overrideValues,
      simulation.applyToAllCheckpoints,
      simulation.affectedCheckpointIds,
      uiSelections?.selectedCheckpointId,
      uiSelections?.selectedHotspotId,
    ]
  );
  currentEnvelopeRef.current = currentEnvelope;

  // Structural fingerprint triggers faster saves after completed workflow actions.
  const structuralKey = useMemo(
    () =>
      JSON.stringify({
        hasResult: Boolean(planner.result),
        selectedRouteId: weather.selectedRouteId,
        weatherKeys: Object.keys(weather.weatherByRoute || {}).filter(
          (k) => weather.weatherByRoute[k]?.status === 'loaded'
        ),
        riskKeys: Object.keys(risk.riskByRoute || {}).filter(
          (k) => risk.riskByRoute[k]?.status === 'loaded'
        ),
        hasRec: Boolean(recommendations.data),
        forecastViewMode: forecast.viewMode,
        hasAdvisor: Boolean(departureAdvisor.data),
        scenarioViewActive: Boolean(departureAdvisor.scenarioViewActive),
        hasSim: Boolean(simulation.data),
        simViewActive: Boolean(simulation.simulationViewActive),
      }),
    [
      planner.result,
      weather.selectedRouteId,
      weather.weatherByRoute,
      risk.riskByRoute,
      recommendations.data,
      forecast.viewMode,
      departureAdvisor.data,
      departureAdvisor.scenarioViewActive,
      simulation.data,
      simulation.simulationViewActive,
    ]
  );

  // Automatically capture changes into local backup & schedule debounced backend sync.
  useEffect(() => {
    if (!userId || !readyRef.current || restorationStatus !== 'ready' || conflictState) {
      return undefined;
    }

    const fingerprint = computeWorkspaceFingerprint(currentEnvelope);
    if (fingerprint === syncedFingerprintRef.current && !pendingLocalSyncRef.current) {
      structuralKeyRef.current = structuralKey;
      return undefined;
    }

    if (fingerprint === localFingerprintRef.current) {
      return undefined;
    }

    localFingerprintRef.current = fingerprint;
    // New user edits clear any prior permanent-failure block and reset transient retry backoff.
    retryControllerRef.current?.noteFingerprintChanged(fingerprint);

    // Never save completely blank untouched workspaces.
    if (serverVersionRef.current === null && isWorkspaceEnvelopeEmpty(currentEnvelope)) {
      return undefined;
    }

    pendingLocalSyncRef.current = true;
    writeLocalWorkspaceBackup(userId, {
      baseVersion: serverVersionRef.current,
      pendingSync: true,
      envelope: currentEnvelope,
    });

    const isMajorAction = structuralKey !== structuralKeyRef.current;
    structuralKeyRef.current = structuralKey;
    const delayMs = isMajorAction ? ACTION_FLUSH_MS : INPUT_DEBOUNCE_MS;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      flushSaveEnvelope(currentEnvelope);
    }, delayMs);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    userId,
    restorationStatus,
    conflictState,
    currentEnvelope,
    structuralKey,
    flushSaveEnvelope,
    clearRetryTimer,
  ]);

  // Retry synchronizing unsaved local changes ONLY when network/backend genuinely reconnects,
  // never automatically retrying blocked permanent 4xx errors or overlapping active backoff timers.
  useEffect(() => {
    const prevHealth = prevHealthStatusRef.current;
    prevHealthStatusRef.current = healthStatus;

    if (!userId || restorationStatus !== 'ready') {
      return undefined;
    }

    const retryPendingSync = () => {
      const retryCtrl = retryControllerRef.current;
      if (
        !pendingLocalSyncRef.current ||
        conflictRef.current ||
        inFlightSaveRef.current ||
        retryCtrl?.hasPendingTimer()
      ) {
        return;
      }
      const backup = readLocalWorkspaceBackup(userId);
      const envelopeToSync = compactWorkspaceEnvelope(
        backup?.envelope || currentEnvelopeRef.current
      );
      if (!envelopeToSync) {
        return;
      }
      const fp = computeWorkspaceFingerprint(envelopeToSync);
      if (retryCtrl?.isAutoBlocked(fp)) {
        return;
      }
      flushSaveRef.current?.(envelopeToSync);
    };

    if (
      prevHealth !== 'connected' &&
      healthStatus === 'connected' &&
      pendingLocalSyncRef.current
    ) {
      retryPendingSync();
    }

    const unsubscribe = subscribeBackendReachable(retryPendingSync);
    window.addEventListener('online', retryPendingSync);

    return () => {
      unsubscribe();
      window.removeEventListener('online', retryPendingSync);
    };
  }, [userId, restorationStatus, healthStatus]);

  const syncNow = useCallback(() => {
    if (!userId || restorationStatus !== 'ready') {
      return;
    }
    retryControllerRef.current?.markManualRetry();
    const backup = readLocalWorkspaceBackup(userId);
    const target = backup?.pendingSync ? backup.envelope : currentEnvelopeRef.current;
    flushSaveEnvelope(target, { manual: true });
  }, [userId, restorationStatus, flushSaveEnvelope]);

  const resolveConflictKeepServer = useCallback(() => {
    if (!conflictState?.serverWorkspace || !userId) {
      return;
    }
    const serverWs = conflictState.serverWorkspace;
    retryControllerRef.current?.markSuccess();
    applyEnvelopeToHooks(serverWs);
    serverVersionRef.current = serverWs.version;
    const fp = computeWorkspaceFingerprint(serverWs);
    syncedFingerprintRef.current = fp;
    localFingerprintRef.current = fp;
    pendingLocalSyncRef.current = false;
    clearLocalWorkspaceBackup(userId);
    setConflictState(null);
    setRestorationNotice('Loaded newer server workspace and discarded conflicting local draft.');
    setSaveState({
      status: 'saved',
      version: serverWs.version,
      lastSavedAt: new Date().toLocaleTimeString(),
      error: null,
      pendingLocalSync: false,
    });
  }, [conflictState, userId, applyEnvelopeToHooks]);

  const resolveConflictKeepLocal = useCallback(() => {
    if (!conflictState?.localEnvelope) {
      return;
    }
    const localEnv = conflictState.localEnvelope;
    retryControllerRef.current?.markManualRetry();
    applyEnvelopeToHooks(localEnv);
    setConflictState(null);
    flushSaveEnvelope(localEnv, { forceOverwrite: true, manual: true });
  }, [conflictState, applyEnvelopeToHooks, flushSaveEnvelope]);

  const clearWorkspace = useCallback(async () => {
    if (!userId || isClearing) {
      return;
    }
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    retryControllerRef.current?.markSuccess();
    setIsClearing(true);
    try {
      await clearServerWorkspace();
      clearLocalWorkspaceBackup(userId);
      serverVersionRef.current = null;
      pendingLocalSyncRef.current = false;

      planner.resetForm();
      weather.resetWeather();
      risk.resetRisk();
      risk.setLoadProfile('STANDARD_TRUCK');
      recommendations.resetRecommendations();
      forecast.resetForecasts();
      departureAdvisor.resetDepartureAdvisor();
      simulation.resetSimulation();
      onHydrateUiSelections?.({ selectedCheckpointId: null, selectedHotspotId: null });

      const emptyFp = computeWorkspaceFingerprint(buildWorkspaceEnvelope({}));
      syncedFingerprintRef.current = emptyFp;
      localFingerprintRef.current = emptyFp;
      setConflictState(null);
      setCompactionNotice(null);
      setRestoredFromServer(false);
      setRestorationNotice('Active workspace cleared. Dispatch History remains intact.');
      setSaveState({
        status: 'cleared',
        version: null,
        lastSavedAt: null,
        error: null,
        pendingLocalSync: false,
      });
    } catch (err) {
      setSaveState((prev) => ({
        ...prev,
        status: 'error',
        error: err?.message || 'Unable to clear server workspace right now.',
      }));
    } finally {
      setIsClearing(false);
    }
  }, [
    userId,
    isClearing,
    planner,
    weather,
    risk,
    recommendations,
    forecast,
    departureAdvisor,
    simulation,
    onHydrateUiSelections,
  ]);

  const dismissNotice = useCallback(() => {
    setRestorationNotice(null);
  }, []);

  const retryRestore = useCallback(() => {
    setRestoreTrigger((n) => n + 1);
  }, []);

  const hasWorkspaceContent = useMemo(
    () => !isWorkspaceEnvelopeEmpty(currentEnvelope),
    [currentEnvelope]
  );

  return {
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
  };
}
