import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractFieldErrors,
  normalizeAppPath,
  validateLoginInputs,
  validateRegisterInputs,
} from './authUtils.js';

test('normalizeAppPath restricts paths to known SPA routes cleanly', () => {
  assert.equal(normalizeAppPath('/'), '/');
  assert.equal(normalizeAppPath('/login/'), '/login');
  assert.equal(normalizeAppPath('/register'), '/register');
  assert.equal(normalizeAppPath('/history/'), '/history');
  assert.equal(normalizeAppPath('/unknown-route'), '/');
});

test('validateLoginInputs catches missing username or password', () => {
  const err = validateLoginInputs({ username: '   ', password: '' });
  assert.equal(err.username, 'Username is required.');
  assert.equal(err.password, 'Password is required.');
  assert.equal(validateLoginInputs({ username: 'alex', password: 'secret' }), null);
});

test('validateRegisterInputs validates username, email, password strength, and confirmation', () => {
  const err = validateRegisterInputs({
    username: 'ab',
    email: 'bad-email',
    password: 'short',
    confirmPassword: 'other',
  });
  assert.match(err.username, /at least 3/);
  assert.match(err.email, /valid email/);
  assert.match(err.password, /at least 8/);
  assert.match(err.confirm_password, /do not match/);

  const ok = validateRegisterInputs({
    username: 'dispatcher_alex',
    email: 'alex@example.com',
    password: 'StrongPassword!99',
    confirmPassword: 'StrongPassword!99',
  });
  assert.equal(ok, null);
});

test('extractFieldErrors unpacks DRF field detail arrays', () => {
  const mapped = extractFieldErrors({
    payload: {
      details: {
        email: ['An account with this email address already exists.'],
        password: ['This password is too common.'],
      },
    },
  });
  assert.equal(mapped.email, 'An account with this email address already exists.');
  assert.equal(mapped.password, 'This password is too common.');
});
