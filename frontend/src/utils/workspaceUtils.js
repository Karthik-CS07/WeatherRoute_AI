import { SIMULATION_OVERRIDE_FIELDS } from './constants.js';

export const WORKSPACE_STORAGE_PREFIX = 'weatherroute_active_workspace_v1_user_';
export const MAX_CLIENT_WORKSPACE_BYTES = 1_500_000;
export const BASE_SYNC_RETRY_DELAY_MS = 4000;
export const MAX_SYNC_RETRY_DELAY_MS = 60000;
export const MAX_AUTO_SYNC_RETRIES = 5;

const SENSITIVE_KEY_TOKENS = new Set([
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
]);

export function buildDefaultSimulationControls(baselineLoadProfile = 'STANDARD_TRUCK') {
  const overrideValues = {};
  for (const field of SIMULATION_OVERRIDE_FIELDS) {
    overrideValues[field.key] = field.defaultValue;
  }
  return {
    simulationName: 'Storm & Load Stress Test',
    simulatedLoadProfile: baselineLoadProfile || 'STANDARD_TRUCK',
    departureDelayHours: 0,
    enabledOverrides: {},
    overrideValues,
    applyToAllCheckpoints: true,
    affectedCheckpointIds: [],
  };
}

export function sanitizeWorkspaceData(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeWorkspaceData(item));
  }
  if (value && typeof value === 'object') {
    const cleaned = {};
    for (const [key, item] of Object.entries(value)) {
      if (SENSITIVE_KEY_TOKENS.has(String(key).toLowerCase())) {
        continue;
      }
      if (item === undefined || typeof item === 'function') {
        continue;
      }
      cleaned[key] = sanitizeWorkspaceData(item);
    }
    return cleaned;
  }
  return value;
}

export function getWorkspaceUtf8ByteLength(obj) {
  const text = JSON.stringify(obj);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function compactAdvisorData(advisorData) {
  if (!advisorData || typeof advisorData !== 'object') {
    return advisorData;
  }
  const scenarios = Array.isArray(advisorData.scenarios)
    ? advisorData.scenarios.map((scenario) => {
        if (!scenario || typeof scenario !== 'object') {
          return scenario;
        }
        const routes = Array.isArray(scenario.routes)
          ? scenario.routes.map((rt) => {
              if (!rt || typeof rt !== 'object') {
                return rt;
              }
              const slimRoute = { ...rt };
              delete slimRoute.checkpoint_assessments;
              return slimRoute;
            })
          : scenario.routes;
        return { ...scenario, routes };
      })
    : advisorData.scenarios;

  return { ...advisorData, scenarios };
}

/**
 * Progressively compacts an existing workspace envelope so large transient caches
 * and redundant nested checkpoint blobs never exceed Django's upload limit while
 * preserving essential route geometry, load profile, and user settings.
 */
export function compactWorkspaceEnvelope(envelope, maxBytes = MAX_CLIENT_WORKSPACE_BYTES) {
  if (!envelope || typeof envelope !== 'object') {
    return envelope;
  }

  const rawPayload = envelope.payload && typeof envelope.payload === 'object' ? envelope.payload : {};
  const payload = sanitizeWorkspaceData({
    ...rawPayload,
    forecast_state: {
      selectedHourOffset: rawPayload.forecast_state?.selectedHourOffset ?? 0,
      viewMode: rawPayload.forecast_state?.viewMode || 'eta',
      heatmapEnabled: rawPayload.forecast_state?.heatmapEnabled ?? true,
      // Exclude multi-hour 0-48h forecastCache blobs; restored automatically from cached backend API.
      forecastCache: {},
    },
  });

  const compacted = {
    origin: String(envelope.origin || '').trim().slice(0, 255),
    destination: String(envelope.destination || '').trim().slice(0, 255),
    departure_input: String(envelope.departure_input || '').trim().slice(0, 64),
    load_profile: String(envelope.load_profile || 'STANDARD_TRUCK').trim().slice(0, 64),
    selected_route_id: envelope.selected_route_id ? String(envelope.selected_route_id).slice(0, 64) : '',
    payload,
  };

  let compactionNotice = payload.compaction_notice || null;

  if (getWorkspaceUtf8ByteLength(compacted) > maxBytes && payload.departure_advisor?.data) {
    payload.departure_advisor = {
      ...payload.departure_advisor,
      data: compactAdvisorData(payload.departure_advisor.data),
    };
    compactionNotice =
      'Large departure advisor checkpoint details were compacted to keep active workspace sync lightweight.';
  }

  if (getWorkspaceUtf8ByteLength(compacted) > maxBytes && payload.departure_advisor?.data) {
    payload.departure_advisor = {
      ...payload.departure_advisor,
      data: null,
      scenarioViewActive: false,
    };
    compactionNotice =
      'Large departure advisor results were excluded from server sync; route geometry and settings remain preserved.';
  }

  if (getWorkspaceUtf8ByteLength(compacted) > maxBytes && payload.simulation_state?.data) {
    payload.simulation_state = {
      ...payload.simulation_state,
      data: null,
      simulationViewActive: false,
    };
    compactionNotice =
      'Large simulation result snapshots were excluded from server sync; simulation controls and route geometry remain preserved.';
  }

  if (getWorkspaceUtf8ByteLength(compacted) > maxBytes) {
    payload.weather_by_route = {};
    payload.risk_by_route = {};
    payload.recommendation_data = null;
    compactionNotice =
      'Large derived weather/risk snapshots were excluded from server sync; core route configuration and geometry remain preserved.';
  }

  if (compactionNotice) {
    payload.compaction_notice = compactionNotice;
  }

  return compacted;
}

export function validateWorkspaceSyncPayload(
  envelope,
  { maxBytes = MAX_CLIENT_WORKSPACE_BYTES, baseVersion = null, forceOverwrite = false } = {}
) {
  if (!envelope || typeof envelope !== 'object' || !envelope.payload) {
    return {
      ok: false,
      bytes: 0,
      maxBytes,
      error: 'Workspace payload is missing or invalid.',
    };
  }

  const wireBody = {
    base_version: baseVersion,
    force_overwrite: Boolean(forceOverwrite),
    origin: envelope.origin || '',
    destination: envelope.destination || '',
    departure_input: envelope.departure_input || '',
    load_profile: envelope.load_profile || 'STANDARD_TRUCK',
    selected_route_id: envelope.selected_route_id || '',
    payload: envelope.payload,
  };
  const bytes = getWorkspaceUtf8ByteLength(wireBody);

  if (bytes > maxBytes) {
    return {
      ok: false,
      bytes,
      maxBytes,
      error: `Workspace payload (${Math.ceil(bytes / 1024)} KB) exceeds the ${Math.floor(
        maxBytes / 1024
      )} KB sync limit even after excluding transient forecast caches. Your draft remains saved locally.`,
    };
  }

  return { ok: true, bytes, maxBytes, error: null };
}

export function classifyWorkspaceSyncError(err) {
  if (!err) {
    return { category: 'transient', retryable: true, isConflict: false };
  }
  if (err.isLocalValidation || err.isPayloadTooLarge) {
    return { category: 'permanent', retryable: false, isConflict: false };
  }
  const status = typeof err.status === 'number' ? err.status : null;
  if (status === 409 && err?.payload?.error_code === 'version_conflict') {
    return { category: 'conflict', retryable: false, isConflict: true };
  }
  if (status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return { category: 'permanent', retryable: false, isConflict: false };
  }
  return { category: 'transient', retryable: true, isConflict: false };
}

export function computeWorkspaceRetryDelayMs(
  attempt,
  { baseMs = BASE_SYNC_RETRY_DELAY_MS, maxMs = MAX_SYNC_RETRY_DELAY_MS } = {}
) {
  const safeAttempt = Math.max(0, Number.isFinite(attempt) ? Math.floor(attempt) : 0);
  return Math.min(maxMs, baseMs * 2 ** safeAttempt);
}

/**
 * Shared single-flight workspace sync retry controller.
 * Blocks automatic retries on permanent 4xx/validation errors until either a new
 * workspace fingerprint arrives or the user triggers a manual Retry Sync, while
 * scheduling bounded exponential backoff on transient failures.
 */
export function createWorkspaceRetryController({
  baseDelayMs = BASE_SYNC_RETRY_DELAY_MS,
  maxDelayMs = MAX_SYNC_RETRY_DELAY_MS,
  maxRetries = MAX_AUTO_SYNC_RETRIES,
} = {}) {
  let retryTimer = null;
  let retryAttempt = 0;
  let blockedFingerprint = null;
  let inFlight = false;
  let queuedTask = null;

  function clearTimer() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  return {
    clearTimer,
    hasPendingTimer() {
      return retryTimer !== null;
    },
    isInFlight() {
      return inFlight;
    },
    getRetryAttempt() {
      return retryAttempt;
    },
    getBlockedFingerprint() {
      return blockedFingerprint;
    },
    isAutoBlocked(fingerprint) {
      return Boolean(blockedFingerprint && fingerprint && blockedFingerprint === fingerprint);
    },
    noteFingerprintChanged(fingerprint) {
      if (blockedFingerprint && blockedFingerprint !== fingerprint) {
        blockedFingerprint = null;
      }
      retryAttempt = 0;
      clearTimer();
    },
    markManualRetry() {
      blockedFingerprint = null;
      retryAttempt = 0;
      clearTimer();
    },
    markSuccess() {
      blockedFingerprint = null;
      retryAttempt = 0;
      clearTimer();
    },
    markPermanentFailure(fingerprint) {
      blockedFingerprint = fingerprint || '__blocked__';
      retryAttempt = 0;
      clearTimer();
    },
    async runSingleFlight(payload, executor) {
      if (inFlight) {
        queuedTask = payload;
        return null;
      }
      inFlight = true;
      try {
        return await executor(payload);
      } finally {
        inFlight = false;
        const nextPayload = queuedTask;
        queuedTask = null;
        if (nextPayload !== null) {
          await this.runSingleFlight(nextPayload, executor);
        }
      }
    },
    scheduleTransientRetry(callback) {
      clearTimer();
      if (retryAttempt >= maxRetries || typeof callback !== 'function') {
        return null;
      }
      const delayMs = computeWorkspaceRetryDelayMs(retryAttempt, {
        baseMs: baseDelayMs,
        maxMs: maxDelayMs,
      });
      retryAttempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        callback();
      }, delayMs);
      return delayMs;
    },
  };
}

/**
 * Normalizes and compacts live dashboard hook states into the workspace API envelope.
 * Excludes large transient 0-48h hourly forecastCache windows, auth secrets, and loading flags.
 */
export function buildWorkspaceEnvelope({
  origin = '',
  destination = '',
  departureInput = '',
  loadProfile = 'STANDARD_TRUCK',
  selectedRouteId = null,
  plannerResult = null,
  weatherByRoute = {},
  riskByRoute = {},
  recommendationData = null,
  forecastState = null,
  departureAdvisorState = null,
  simulationState = null,
  uiSelections = null,
  clientUpdatedAt = null,
}) {
  const cleanWeather = {};
  for (const [routeId, entry] of Object.entries(weatherByRoute || {})) {
    if (entry?.status === 'loaded' && entry?.data) {
      cleanWeather[routeId] = { status: 'loaded', data: entry.data };
    }
  }

  const cleanRisk = {};
  for (const [routeId, entry] of Object.entries(riskByRoute || {})) {
    if (entry?.status === 'loaded' && entry?.data) {
      cleanRisk[routeId] = {
        status: 'loaded',
        data: entry.data,
        profileUsed: entry.profileUsed || loadProfile || 'STANDARD_TRUCK',
      };
    }
  }

  const defaultSimControls = buildDefaultSimulationControls(loadProfile);
  const simControls = {
    simulationName:
      simulationState?.simulationName ?? defaultSimControls.simulationName,
    simulatedLoadProfile:
      simulationState?.simulatedLoadProfile ?? defaultSimControls.simulatedLoadProfile,
    departureDelayHours:
      simulationState?.departureDelayHours ?? defaultSimControls.departureDelayHours,
    enabledOverrides:
      simulationState?.enabledOverrides ?? defaultSimControls.enabledOverrides,
    overrideValues:
      simulationState?.overrideValues ?? defaultSimControls.overrideValues,
    applyToAllCheckpoints:
      simulationState?.applyToAllCheckpoints ?? defaultSimControls.applyToAllCheckpoints,
    affectedCheckpointIds:
      simulationState?.affectedCheckpointIds ?? defaultSimControls.affectedCheckpointIds,
  };

  const payload = sanitizeWorkspaceData({
    schema_version: 1,
    planner_result: plannerResult || null,
    weather_by_route: cleanWeather,
    risk_by_route: cleanRisk,
    recommendation_data: recommendationData || null,
    forecast_state: {
      selectedHourOffset: forecastState?.selectedHourOffset ?? 0,
      viewMode: forecastState?.viewMode || 'eta',
      heatmapEnabled: forecastState?.heatmapEnabled ?? true,
      forecastCache: {},
    },
    departure_advisor: {
      data: departureAdvisorState?.data || null,
      selectedScenarioId: departureAdvisorState?.selectedScenarioId || null,
      scenarioViewActive: Boolean(departureAdvisorState?.scenarioViewActive),
    },
    simulation_state: {
      data: simulationState?.data || null,
      simulationViewActive: Boolean(simulationState?.simulationViewActive),
      controls: simControls,
    },
    ui_selections: {
      selectedCheckpointId: uiSelections?.selectedCheckpointId || null,
      selectedHotspotId: uiSelections?.selectedHotspotId || null,
    },
    ...(clientUpdatedAt ? { client_updated_at: clientUpdatedAt } : {}),
  });

  return compactWorkspaceEnvelope(
    {
      origin: String(origin || '').trim().slice(0, 255),
      destination: String(destination || '').trim().slice(0, 255),
      departure_input: String(departureInput || '').trim().slice(0, 64),
      load_profile: String(loadProfile || 'STANDARD_TRUCK').trim().slice(0, 64),
      selected_route_id: selectedRouteId ? String(selectedRouteId).slice(0, 64) : '',
      payload,
    },
    MAX_CLIENT_WORKSPACE_BYTES
  );
}

export function isWorkspaceEnvelopeEmpty(envelope) {
  if (!envelope || typeof envelope !== 'object') {
    return true;
  }
  const p = envelope.payload || {};
  const sim = p.simulation_state || {};
  const simControls = sim.controls || {};
  const hasEnabledOverrides = Object.values(simControls.enabledOverrides || {}).some(Boolean);
  const forecast = p.forecast_state || {};
  const hasForecastCache = Object.keys(forecast.forecastCache || {}).length > 0;

  return (
    !envelope.origin &&
    !envelope.destination &&
    !envelope.departure_input &&
    envelope.load_profile === 'STANDARD_TRUCK' &&
    !envelope.selected_route_id &&
    !p.planner_result &&
    Object.keys(p.weather_by_route || {}).length === 0 &&
    Object.keys(p.risk_by_route || {}).length === 0 &&
    !p.recommendation_data &&
    !hasForecastCache &&
    (forecast.selectedHourOffset ?? 0) === 0 &&
    !(p.departure_advisor && p.departure_advisor.data) &&
    !sim.data &&
    !hasEnabledOverrides &&
    (simControls.departureDelayHours ?? 0) === 0
  );
}

/**
 * Computes a deterministic fingerprint over all persistent workspace fields
 * (excluding volatile client_updated_at timestamps) to avoid duplicate saves.
 */
export function computeWorkspaceFingerprint(envelope) {
  if (!envelope || typeof envelope !== 'object') {
    return '';
  }
  const payloadCopy = { ...(envelope.payload || {}) };
  delete payloadCopy.client_updated_at;
  delete payloadCopy.compaction_notice;
  if (payloadCopy.forecast_state && typeof payloadCopy.forecast_state === 'object') {
    payloadCopy.forecast_state = {
      ...payloadCopy.forecast_state,
      forecastCache: {},
    };
  }

  const comparable = {
    origin: envelope.origin || '',
    destination: envelope.destination || '',
    departure_input: envelope.departure_input || '',
    load_profile: envelope.load_profile || 'STANDARD_TRUCK',
    selected_route_id: envelope.selected_route_id || '',
    payload: payloadCopy,
  };
  return JSON.stringify(comparable);
}

export function getLocalWorkspaceKey(userId) {
  if (!userId) {
    return null;
  }
  return `${WORKSPACE_STORAGE_PREFIX}${userId}`;
}

function resolveBrowserStorage(storage) {
  if (storage) {
    return storage;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function readLocalWorkspaceBackup(userId, storage = null) {
  const store = resolveBrowserStorage(storage);
  const key = getLocalWorkspaceKey(userId);
  if (!store || !key) {
    return null;
  }

  try {
    const raw = store.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      String(parsed.userId) !== String(userId) ||
      !parsed.envelope ||
      typeof parsed.envelope !== 'object' ||
      typeof parsed.envelope.payload !== 'object'
    ) {
      store.removeItem(key);
      return null;
    }
    return {
      userId: parsed.userId,
      baseVersion:
        typeof parsed.baseVersion === 'number' ? parsed.baseVersion : null,
      pendingSync: Boolean(parsed.pendingSync),
      savedAt: parsed.savedAt || null,
      envelope: parsed.envelope,
    };
  } catch {
    // Discard corrupted localStorage JSON cleanly rather than crashing startup.
    try {
      store.removeItem(key);
    } catch {
      // Ignore storage cleanup error.
    }
    return null;
  }
}

export function writeLocalWorkspaceBackup(userId, record, storage = null) {
  const store = resolveBrowserStorage(storage);
  const key = getLocalWorkspaceKey(userId);
  if (!store || !key || !record?.envelope) {
    return false;
  }

  try {
    const safeRecord = {
      userId,
      baseVersion:
        typeof record.baseVersion === 'number' ? record.baseVersion : null,
      pendingSync: Boolean(record.pendingSync),
      savedAt: record.savedAt || new Date().toISOString(),
      envelope: sanitizeWorkspaceData(record.envelope),
    };
    store.setItem(key, JSON.stringify(safeRecord));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalWorkspaceBackup(userId, storage = null) {
  const store = resolveBrowserStorage(storage);
  const key = getLocalWorkspaceKey(userId);
  if (!store || !key) {
    return;
  }
  try {
    store.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

export function purgeAllWorkspaceBackups(storage = null) {
  const store = resolveBrowserStorage(storage);
  if (!store) {
    return;
  }
  try {
    const keysToRemove = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(WORKSPACE_STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {
    // Ignore storage scan errors.
  }
}

/**
 * Resolves initial startup/refresh recovery between server state and pending local backup
 * without allowing an older local backup to overwrite a newer server revision.
 */
export function resolveWorkspaceRecovery({ serverWorkspace, localBackup }) {
  const hasPendingLocal = Boolean(localBackup?.pendingSync && localBackup?.envelope);

  if (hasPendingLocal) {
    const compactedLocal = compactWorkspaceEnvelope(localBackup.envelope);
    if (!serverWorkspace) {
      return {
        source: 'local_pending',
        envelope: compactedLocal,
        baseVersion: null,
        needsSync: true,
        notice:
          'Recovered unsynchronized workspace changes from local backup and queued sync to server.',
      };
    }

    const localBaseVersion = localBackup.baseVersion ?? 0;
    if (localBaseVersion === serverWorkspace.version) {
      return {
        source: 'local_pending',
        envelope: compactedLocal,
        baseVersion: serverWorkspace.version,
        needsSync: true,
        notice:
          'Recovered pending local workspace changes and queued synchronization with server.',
      };
    }

    if (
      computeWorkspaceFingerprint(compactedLocal) ===
      computeWorkspaceFingerprint(serverWorkspace)
    ) {
      return {
        source: 'server',
        envelope: serverWorkspace,
        baseVersion: serverWorkspace.version,
        needsSync: false,
        notice: 'Active workspace restored.',
      };
    }

    return {
      source: 'conflict',
      envelope: serverWorkspace,
      serverWorkspace,
      localBackup: { ...localBackup, envelope: compactedLocal },
      baseVersion: serverWorkspace.version,
      needsSync: false,
      notice:
        'A newer server workspace and unsaved local edits both exist. Choose which version to keep.',
    };
  }

  if (serverWorkspace) {
    return {
      source: 'server',
      envelope: serverWorkspace,
      baseVersion: serverWorkspace.version,
      needsSync: false,
      notice:
        'Active workspace restored from server. Saved weather/forecast snapshots are restored historical data.',
    };
  }

  return {
    source: 'empty',
    envelope: null,
    baseVersion: null,
    needsSync: false,
    notice: null,
  };
}

/**
 * Coalesces rapid workspace mutations into a single delayed save callback.
 */
export function createDebouncedScheduler(fn, delayMs = 750) {
  let timer = null;

  return {
    schedule(...args) {
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delayMs);
    },
    cancel() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    isPending() {
      return timer !== null;
    },
  };
}

