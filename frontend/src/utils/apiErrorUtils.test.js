import assert from 'node:assert/strict';
import test from 'node:test';

import { extractSafeApiErrorMessage, normalizeNetworkError } from './apiErrorUtils.js';

test('extractSafeApiErrorMessage prefers sanitized message or detail fields', () => {
  assert.equal(
    extractSafeApiErrorMessage({
      status: 400,
      payload: { status: 'error', message: 'Invalid origin coordinates.' },
    }),
    'Invalid origin coordinates.'
  );

  assert.equal(
    extractSafeApiErrorMessage({
      status: 403,
      payload: { detail: 'CSRF Failed: CSRF token missing.' },
    }),
    'CSRF Failed: CSRF token missing.'
  );
});

test('extractSafeApiErrorMessage hides raw HTML, tracebacks, and empty proxy 500 bodies', () => {
  const html500 = extractSafeApiErrorMessage({
    status: 500,
    payload: '<!DOCTYPE html><html><body><h1>Server Error</h1></body></html>',
  });
  assert.equal(html500.includes('<html>'), false);
  assert.match(html500, /temporarily unavailable/i);

  const traceErr = extractSafeApiErrorMessage({
    status: 502,
    payload: 'Traceback (most recent call last):\n  File "views.py"',
  });
  assert.equal(traceErr.includes('Traceback'), false);
  assert.match(traceErr, /temporarily unavailable/i);

  const empty500 = extractSafeApiErrorMessage({ status: 500, payload: '' });
  assert.match(empty500, /temporarily unavailable/i);
});

test('normalizeNetworkError converts Failed to fetch TypeError cleanly', () => {
  const normalized = normalizeNetworkError(new TypeError('Failed to fetch'));
  assert.equal(normalized.isNetworkError, true);
  assert.match(normalized.message, /Unable to reach the WeatherRoute AI backend/i);
});
