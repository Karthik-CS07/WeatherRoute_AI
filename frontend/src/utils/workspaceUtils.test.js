import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_CLIENT_WORKSPACE_BYTES,
  buildWorkspaceEnvelope,
  classifyWorkspaceSyncError,
  clearLocalWorkspaceBackup,
  compactWorkspaceEnvelope,
  computeWorkspaceFingerprint,
  computeWorkspaceRetryDelayMs,
  createDebouncedScheduler,
  createWorkspaceRetryController,
  isWorkspaceEnvelopeEmpty,
  purgeAllWorkspaceBackups,
  readLocalWorkspaceBackup,
  resolveWorkspaceRecovery,
  validateWorkspaceSyncPayload,
  writeLocalWorkspaceBackup,
} from './workspaceUtils.js';

function createMemoryStorage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key(index) {
      return Array.from(data.keys())[index] ?? null;
    },
    getItem(k) {
      return data.has(k) ? data.get(k) : null;
    },
    setItem(k, v) {
      data.set(k, String(v));
    },
    removeItem(k) {
      data.delete(k);
    },
  };
}

test('buildWorkspaceEnvelope sanitizes secrets and detects empty vs populated state', () => {
  const emptyEnv = buildWorkspaceEnvelope({});
  assert.equal(isWorkspaceEnvelopeEmpty(emptyEnv), true);

  const env = buildWorkspaceEnvelope({
    origin: 'Dallas, Texas',
    destination: 'Houston, Texas',
    loadProfile: 'HEAVY_LOAD',
    selectedRouteId: 'route_1',
    plannerResult: {
      routes: [{ route_id: 'route_1' }],
      password: 'secret-should-be-stripped',
      nested: { csrftoken: 'abc', keep: 123 },
    },
  });

  assert.equal(isWorkspaceEnvelopeEmpty(env), false);
  assert.equal(env.payload.planner_result.password, undefined);
  assert.equal(env.payload.planner_result.nested.csrftoken, undefined);
  assert.equal(env.payload.planner_result.nested.keep, 123);
});

test('computeWorkspaceFingerprint ignores volatile client_updated_at timestamps', () => {
  const env1 = buildWorkspaceEnvelope({
    origin: 'Dallas',
    destination: 'Austin',
    clientUpdatedAt: '2026-12-17T08:00:00Z',
  });
  const env2 = buildWorkspaceEnvelope({
    origin: 'Dallas',
    destination: 'Austin',
    clientUpdatedAt: '2026-12-17T09:30:00Z',
  });

  assert.equal(computeWorkspaceFingerprint(env1), computeWorkspaceFingerprint(env2));
});

test('createDebouncedScheduler coalesces rapid workspace edits into one final save', async () => {
  const calls = [];
  const scheduler = createDebouncedScheduler((val) => calls.push(val), 20);

  scheduler.schedule('D');
  scheduler.schedule('Da');
  scheduler.schedule('Dal');
  scheduler.schedule('Dallas');
  assert.equal(scheduler.isPending(), true);

  await new Promise((r) => setTimeout(r, 45));
  assert.deepEqual(calls, ['Dallas']);
  assert.equal(scheduler.isPending(), false);
});

test('user-scoped localStorage backup isolates users, handles logout purge, and discards corrupted JSON', () => {
  const storage = createMemoryStorage();
  const envA = buildWorkspaceEnvelope({ origin: 'Dallas', destination: 'Houston' });

  writeLocalWorkspaceBackup(
    101,
    { baseVersion: 2, pendingSync: true, envelope: envA },
    storage
  );

  // User 202 must never see User 101's workspace on same browser
  assert.equal(readLocalWorkspaceBackup(202, storage), null);
  const loadedA = readLocalWorkspaceBackup(101, storage);
  assert.equal(loadedA?.envelope.origin, 'Dallas');
  assert.equal(loadedA?.baseVersion, 2);

  // Corrupted JSON is discarded safely
  storage.setItem('weatherroute_active_workspace_v1_user_101', '{corrupted json');
  assert.equal(readLocalWorkspaceBackup(101, storage), null);
  assert.equal(storage.getItem('weatherroute_active_workspace_v1_user_101'), null);

  // Clear workspace removes only target user's draft; logout purge clears all local drafts
  writeLocalWorkspaceBackup(101, { baseVersion: 1, pendingSync: false, envelope: envA }, storage);
  writeLocalWorkspaceBackup(202, { baseVersion: 1, pendingSync: false, envelope: envA }, storage);
  clearLocalWorkspaceBackup(101, storage);
  assert.equal(readLocalWorkspaceBackup(101, storage), null);
  assert.notEqual(readLocalWorkspaceBackup(202, storage), null);
  purgeAllWorkspaceBackups(storage);
  assert.equal(storage.length, 0);
});

test('failed save fallback + refresh recovery + reconnection sync workflow preserves edits cleanly', () => {
  const storage = createMemoryStorage();

  // 1. User makes changes while backend save fails -> written to local backup as pendingSync
  const offlineDraft = buildWorkspaceEnvelope({
    origin: 'Dallas, Texas',
    destination: 'Houston, Texas',
    selectedRouteId: 'route_2',
    forecastState: { selectedHourOffset: 12, viewMode: 'exploratory', heatmapEnabled: true },
    simulationState: {
      simulationName: 'High Wind Test',
      departureDelayHours: 2,
      enabledOverrides: { wind_speed: true },
    },
  });
  writeLocalWorkspaceBackup(
    7,
    { baseVersion: 1, pendingSync: true, envelope: offlineDraft },
    storage
  );

  // 2. Refresh while server is still at version 1 recovers pending local draft & queues sync
  const serverV1 = {
    version: 1,
    ...buildWorkspaceEnvelope({ origin: 'Dallas, Texas', destination: 'Houston, Texas' }),
  };
  const recovery = resolveWorkspaceRecovery({
    serverWorkspace: serverV1,
    localBackup: readLocalWorkspaceBackup(7, storage),
  });
  assert.equal(recovery.source, 'local_pending');
  assert.equal(recovery.needsSync, true);
  assert.equal(recovery.envelope.selected_route_id, 'route_2');
  assert.equal(recovery.envelope.payload.forecast_state.selectedHourOffset, 12);
  assert.equal(
    recovery.envelope.payload.simulation_state.controls.simulationName,
    'High Wind Test'
  );

  // 3. Reconnection sync succeeds -> clear local pending backup cleanly
  clearLocalWorkspaceBackup(7, storage);
  assert.equal(readLocalWorkspaceBackup(7, storage), null);

  // 4. Subsequent refresh restores directly from server without re-sync
  const serverV2 = { version: 2, ...offlineDraft };
  const serverRestore = resolveWorkspaceRecovery({
    serverWorkspace: serverV2,
    localBackup: readLocalWorkspaceBackup(7, storage),
  });
  assert.equal(serverRestore.source, 'server');
  assert.equal(serverRestore.needsSync, false);
  assert.equal(serverRestore.baseVersion, 2);
});

test('resolveWorkspaceRecovery prevents stale local backup from silently overwriting newer server state', () => {
  const serverEnv = buildWorkspaceEnvelope({
    origin: 'Dallas, Texas',
    destination: 'San Antonio, Texas',
  });
  const serverWorkspace = { version: 3, ...serverEnv };

  const staleLocalEnv = buildWorkspaceEnvelope({
    origin: 'Dallas, Texas',
    destination: 'Houston, Texas',
  });

  const conflict = resolveWorkspaceRecovery({
    serverWorkspace,
    localBackup: {
      baseVersion: 1,
      pendingSync: true,
      envelope: staleLocalEnv,
    },
  });
  assert.equal(conflict.source, 'conflict');
  assert.equal(conflict.envelope.destination, 'San Antonio, Texas');
});

test('buildWorkspaceEnvelope excludes large transient forecastCache while preserving settings and routes', () => {
  const largeForecastCache = {
    'route_1:HEAVY_LOAD': {
      route_id: 'route_1',
      checkpoints: Array.from({ length: 20 }, (_, i) => ({
        checkpoint_id: `cp_${i}`,
        hourly_forecasts: Array.from({ length: 49 }, (__, h) => ({
          hour_offset: h,
          weather: { temperature_c: 15, wind_speed_kmh: 30 },
          risk_assessment: { overall_risk_score: 45, explanation: 'Moderate crosswind risk.' },
        })),
      })),
    },
  };

  const env = buildWorkspaceEnvelope({
    origin: 'Denver, CO',
    destination: 'Salt Lake City, UT',
    departureInput: '2026-12-18T08:00',
    loadProfile: 'HEAVY_LOAD',
    selectedRouteId: 'route_1',
    plannerResult: {
      routes: [
        {
          route_id: 'route_1',
          route_name: 'I-80 W',
          distance_miles: 520.5,
          geometry: {
            type: 'LineString',
            coordinates: [[-104.99, 39.73], [-111.89, 40.76]],
          },
        },
      ],
    },
    forecastState: {
      selectedHourOffset: 16,
      viewMode: 'exploratory',
      heatmapEnabled: false,
      forecastCache: largeForecastCache,
    },
    uiSelections: {
      selectedCheckpointId: 'cp_5',
      selectedHotspotId: 'hs_2',
    },
  });

  assert.deepEqual(env.payload.forecast_state.forecastCache, {});
  assert.equal(env.payload.forecast_state.selectedHourOffset, 16);
  assert.equal(env.payload.forecast_state.viewMode, 'exploratory');
  assert.equal(env.payload.forecast_state.heatmapEnabled, false);
  assert.equal(env.load_profile, 'HEAVY_LOAD');
  assert.equal(env.selected_route_id, 'route_1');
  assert.equal(env.payload.planner_result.routes[0].geometry.type, 'LineString');
  assert.equal(env.payload.ui_selections.selectedCheckpointId, 'cp_5');
});

test('compactWorkspaceEnvelope compacts legacy oversized local backups and validateWorkspaceSyncPayload blocks >limit requests', () => {
  const legacyBloated = {
    origin: 'Seattle, WA',
    destination: 'Portland, OR',
    departure_input: '2026-12-18T09:00',
    load_profile: 'STANDARD_TRUCK',
    selected_route_id: 'route_1',
    payload: {
      schema_version: 1,
      planner_result: {
        routes: [{ route_id: 'route_1', geometry: { type: 'LineString', coordinates: [[-122.3, 47.6], [-122.6, 45.5]] } }],
      },
      forecast_state: {
        selectedHourOffset: 9,
        viewMode: 'exploratory',
        heatmapEnabled: true,
        forecastCache: {
          'route_1:STANDARD_TRUCK': {
            blob: 'X'.repeat(MAX_CLIENT_WORKSPACE_BYTES + 100_000),
          },
        },
      },
    },
  };

  const recovered = resolveWorkspaceRecovery({
    serverWorkspace: null,
    localBackup: {
      userId: 42,
      baseVersion: null,
      pendingSync: true,
      envelope: legacyBloated,
    },
  });

  assert.equal(recovered.source, 'local_pending');
  assert.deepEqual(recovered.envelope.payload.forecast_state.forecastCache, {});
  assert.equal(recovered.envelope.payload.forecast_state.selectedHourOffset, 9);
  assert.equal(validateWorkspaceSyncPayload(recovered.envelope).ok, true);

  // If even stripped payload exceeds small threshold, progressive compaction shrinks advisor/sim blobs
  const compacted = compactWorkspaceEnvelope(
    {
      ...recovered.envelope,
      payload: {
        ...recovered.envelope.payload,
        departure_advisor: {
          selectedScenarioId: 'offset_4h',
          scenarioViewActive: true,
          data: {
            scenarios: [
              {
                scenario_id: 'offset_4h',
                routes: [
                  {
                    route_id: 'route_1',
                    checkpoint_assessments: [{ id: 'cp1', blob: 'Y'.repeat(5000) }],
                  },
                ],
              },
            ],
          },
        },
      },
    },
    1200
  );
  assert.equal(compacted.payload.departure_advisor.selectedScenarioId, 'offset_4h');
  assert.equal(
    compacted.payload.departure_advisor.data?.scenarios?.[0]?.routes?.[0]?.checkpoint_assessments,
    undefined
  );

  // If even stripped payload exceeds limit (e.g., artificially tiny maxBytes), client blocks pre-flight
  const tinyCheck = validateWorkspaceSyncPayload(recovered.envelope, { maxBytes: 120 });
  assert.equal(tinyCheck.ok, false);
  assert.match(tinyCheck.error, /exceeds/i);
});

test('classifyWorkspaceSyncError distinguishes permanent 4xx from transient errors and computes capped backoff', () => {
  assert.equal(classifyWorkspaceSyncError({ status: 413 }).category, 'permanent');
  assert.equal(classifyWorkspaceSyncError({ status: 400 }).category, 'permanent');
  assert.equal(classifyWorkspaceSyncError({ status: 403 }).category, 'permanent');
  assert.equal(classifyWorkspaceSyncError({ isLocalValidation: true }).category, 'permanent');
  assert.equal(
    classifyWorkspaceSyncError({ status: 409, payload: { error_code: 'version_conflict' } }).category,
    'conflict'
  );
  assert.equal(classifyWorkspaceSyncError({ status: 500 }).category, 'transient');
  assert.equal(classifyWorkspaceSyncError({ status: 503 }).category, 'transient');
  assert.equal(classifyWorkspaceSyncError({ isTimeout: true }).category, 'transient');

  assert.equal(computeWorkspaceRetryDelayMs(0), 4000);
  assert.equal(computeWorkspaceRetryDelayMs(1), 8000);
  assert.equal(computeWorkspaceRetryDelayMs(2), 16000);
  assert.equal(computeWorkspaceRetryDelayMs(3), 32000);
  assert.equal(computeWorkspaceRetryDelayMs(4), 60000);
  assert.equal(computeWorkspaceRetryDelayMs(10), 60000);
});

test('createWorkspaceRetryController stops retry loops on 4xx, uses backoff on 5xx, and supports manual Retry Sync', async () => {
  const ctrl = createWorkspaceRetryController({
    baseDelayMs: 15,
    maxDelayMs: 40,
    maxRetries: 2,
  });

  const fp1 = 'fp-route-1';
  // Permanent 4xx (e.g. 413) blocks auto retries completely for unchanged fingerprint
  ctrl.markPermanentFailure(fp1);
  assert.equal(ctrl.isAutoBlocked(fp1), true);
  assert.equal(ctrl.hasPendingTimer(), false);

  // Genuine new edit unblocks auto sync
  ctrl.noteFingerprintChanged('fp-route-2');
  assert.equal(ctrl.isAutoBlocked('fp-route-2'), false);
  assert.equal(ctrl.isAutoBlocked(fp1), false);

  // Manual Retry Sync clears permanent block so user can intentionally retry
  ctrl.markPermanentFailure(fp1);
  assert.equal(ctrl.isAutoBlocked(fp1), true);
  ctrl.markManualRetry();
  assert.equal(ctrl.isAutoBlocked(fp1), false);

  // Transient retries follow backoff and stop once maxRetries reached
  const fired = [];
  const d1 = ctrl.scheduleTransientRetry(() => fired.push('attempt-1'));
  assert.equal(d1, 15);
  assert.equal(ctrl.hasPendingTimer(), true);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(fired, ['attempt-1']);

  const d2 = ctrl.scheduleTransientRetry(() => fired.push('attempt-2'));
  assert.equal(d2, 30);
  await new Promise((r) => setTimeout(r, 45));
  assert.deepEqual(fired, ['attempt-1', 'attempt-2']);

  // Third transient retry exceeds maxRetries (2) -> returns null instead of looping forever
  const d3 = ctrl.scheduleTransientRetry(() => fired.push('attempt-3'));
  assert.equal(d3, null);
  ctrl.markSuccess();
  assert.equal(ctrl.getRetryAttempt(), 0);

  // Overlapping sync calls are serialized via single-flight coalescing
  let maxConcurrent = 0;
  let currentConcurrent = 0;
  const executedOrigins = [];
  const executor = async (item) => {
    currentConcurrent += 1;
    maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
    await new Promise((r) => setTimeout(r, 15));
    executedOrigins.push(item.origin);
    currentConcurrent -= 1;
  };

  await Promise.all([
    ctrl.runSingleFlight({ origin: 'A' }, executor),
    ctrl.runSingleFlight({ origin: 'B' }, executor),
    ctrl.runSingleFlight({ origin: 'C' }, executor),
  ]);
  assert.equal(maxConcurrent, 1);
  assert.deepEqual(executedOrigins, ['A', 'C']);
});
