import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createCoalescedHealthFetcher,
  executeHealthCheckWithRetry,
  isTransientHealthError,
} from './healthUtils.js';

test('isTransientHealthError treats timeouts, network errors, and 5xx as transient', () => {
  const timeoutErr = new Error('Timed out');
  timeoutErr.isTimeout = true;
  assert.equal(isTransientHealthError(timeoutErr), true);

  assert.equal(isTransientHealthError(new TypeError('Failed to fetch')), true);

  const proxyErr = new Error('Bad Gateway');
  proxyErr.status = 502;
  assert.equal(isTransientHealthError(proxyErr), true);

  const clientErr = new Error('Not found');
  clientErr.status = 404;
  assert.equal(isTransientHealthError(clientErr), false);

  const cancelledErr = new Error('Cancelled');
  cancelledErr.isCancelled = true;
  assert.equal(isTransientHealthError(cancelledErr), false);
});

test('executeHealthCheckWithRetry recovers cleanly after a single transient timeout', async () => {
  let calls = 0;
  const result = await executeHealthCheckWithRetry({
    maxRetries: 1,
    retryDelayMs: 0,
    fetcher: async () => {
      calls += 1;
      if (calls === 1) {
        const timeoutErr = new Error('Request timed out while contacting the WeatherRoute AI backend.');
        timeoutErr.isTimeout = true;
        throw timeoutErr;
      }
      return { status: 'success', message: 'WeatherRoute AI backend is running' };
    },
  });

  assert.equal(calls, 2);
  assert.equal(result.status, 'success');
});

test('executeHealthCheckWithRetry surfaces genuine backend failure when consecutive attempts fail', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      executeHealthCheckWithRetry({
        maxRetries: 1,
        retryDelayMs: 0,
        fetcher: async () => {
          calls += 1;
          const err = new Error('Request failed with status 500');
          err.status = 500;
          throw err;
        },
      }),
    /status 500/
  );
  assert.equal(calls, 2);
});

test('executeHealthCheckWithRetry rejects invalid payload without pretending healthy', async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      executeHealthCheckWithRetry({
        maxRetries: 1,
        retryDelayMs: 0,
        fetcher: async () => {
          calls += 1;
          return { status: 'degraded', message: 'Unexpected health payload' };
        },
      }),
    /Unexpected health payload/
  );
  assert.equal(calls, 1);
});

test('createCoalescedHealthFetcher shares one in-flight request across concurrent callers', async () => {
  let fetchCount = 0;
  const coalesced = createCoalescedHealthFetcher(async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { status: 'success', seq: fetchCount };
  });

  const [first, second] = await Promise.all([coalesced(), coalesced()]);
  assert.equal(fetchCount, 1);
  assert.deepEqual(first, second);

  const third = await coalesced();
  assert.equal(fetchCount, 2);
  assert.equal(third.seq, 2);
});
