import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildWorkspaceEnvelope,
  clearLocalWorkspaceBackup,
  computeWorkspaceFingerprint,
  createDebouncedScheduler,
  isWorkspaceEnvelopeEmpty,
  purgeAllWorkspaceBackups,
  readLocalWorkspaceBackup,
  resolveWorkspaceRecovery,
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
