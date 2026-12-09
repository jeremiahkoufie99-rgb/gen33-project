import assert from 'node:assert/strict';
import test from 'node:test';
import { retryDelayForAttempt } from '../config/db.js';

test('database retry delay increases exponentially and caps at 30 seconds', () => {
  assert.equal(retryDelayForAttempt(1), 1_000);
  assert.equal(retryDelayForAttempt(2), 2_000);
  assert.equal(retryDelayForAttempt(3), 4_000);
  assert.equal(retryDelayForAttempt(6), 30_000);
  assert.equal(retryDelayForAttempt(10), 30_000);
});
