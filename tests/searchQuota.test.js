import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateWebSearchQuota } from '../server/searchQuota.js';

test('allows searches below the warning threshold', () => {
  assert.deepEqual(
    evaluateWebSearchQuota({ used: 14, limit: 20, acknowledgedWarning: false }),
    { status: 'allow' },
  );
});

test('warns before using the threshold search and allows an acknowledged retry', () => {
  assert.deepEqual(
    evaluateWebSearchQuota({ used: 15, limit: 20, acknowledgedWarning: false }),
    { status: 'warning', remaining: 5 },
  );
  assert.deepEqual(
    evaluateWebSearchQuota({ used: 15, limit: 20, acknowledgedWarning: true }),
    { status: 'allow' },
  );
});

test('blocks searches at the limit even when the warning was acknowledged', () => {
  assert.deepEqual(
    evaluateWebSearchQuota({ used: 20, limit: 20, acknowledgedWarning: true }),
    { status: 'limit' },
  );
});

test('disables web search when the configured monthly limit is zero', () => {
  assert.deepEqual(
    evaluateWebSearchQuota({ used: 0, limit: 0, acknowledgedWarning: false }),
    { status: 'disabled' },
  );
});
