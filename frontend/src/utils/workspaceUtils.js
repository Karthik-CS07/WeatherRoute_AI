import { SIMULATION_OVERRIDE_FIELDS } from './constants.js';

export const WORKSPACE_STORAGE_PREFIX = 'weatherroute_active_workspace_v1_user_';
export const MAX_CLIENT_WORKSPACE_BYTES = 2_800_000;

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

function getUtf8ByteLength(obj) {
  const text = JSON.stringify(obj);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

/**
 * Normalizes and compacts live dashboard hook states into the workspace API envelope.
 * Never stores auth secrets, transient loading flags, or transient error banners.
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

  const activeCacheKey =
    selectedRouteId && loadProfile ? `${selectedRouteId}:${loadProfile}` : null;
  const rawForecastCache = forecastState?.forecastCache || {};
  const cleanForecastCache = {};
  for (const [cacheKey, forecastData] of Object.entries(rawForecastCache)) {
    if (forecastData && typeof forecastData === 'object') {
      cleanForecastCache[cacheKey] = forecastData;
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

  let compactionNotice = null;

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
      forecastCache: cleanForecastCache,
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

  const envelope = {
    origin: String(origin || '').trim().slice(0, 255),
    destination: String(destination || '').trim().slice(0, 255),
    departure_input: String(departureInput || '').trim().slice(0, 64),
    load_profile: String(loadProfile || 'STANDARD_TRUCK').trim().slice(0, 64),
    selected_route_id: selectedRouteId ? String(selectedRouteId).slice(0, 64) : '',
    payload,
  };

  // Keep payload cleanly beneath server size cap by trimming non-active forecast caches first.
  if (getUtf8ByteLength(envelope) > MAX_CLIENT_WORKSPACE_BYTES) {
    const keys = Object.keys(payload.forecast_state.forecastCache);
    for (const k of keys) {
      if (k !== activeCacheKey) {
        delete payload.forecast_state.forecastCache[k];
        compactionNotice =
          'Inactive route forecast caches were trimmed to keep the saved workspace compact.';
      }
      if (getUtf8ByteLength(envelope) <= MAX_CLIENT_WORKSPACE_BYTES) {
        break;
      }
    }
    if (getUtf8ByteLength(envelope) > MAX_CLIENT_WORKSPACE_BYTES) {
      payload.forecast_state.forecastCache = {};
      compactionNotice =
        'Large hourly forecast windows were excluded from saved workspace state; route geometry and settings remain preserved.';
    }
    if (compactionNotice) {
      payload.compaction_notice = compactionNotice;
    }
  }

  return envelope;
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
    if (!serverWorkspace) {
      return {
        source: 'local_pending',
        envelope: localBackup.envelope,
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
        envelope: localBackup.envelope,
        baseVersion: serverWorkspace.version,
        needsSync: true,
        notice:
          'Recovered pending local workspace changes and queued synchronization with server.',
      };
    }

    if (
      computeWorkspaceFingerprint(localBackup.envelope) ===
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
      localBackup,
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

