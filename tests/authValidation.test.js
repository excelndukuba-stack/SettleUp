import assert from 'node:assert/strict';
import test from 'node:test';
import { getSignUpValidationError } from '../src/authValidation.js';

test('rejects mismatched signup passwords', () => {
  assert.equal(
    getSignUpValidationError({ name: 'Taylor', password: 'settleup1', confirmPassword: 'settleup2' }),
    'Those passwords do not match.',
  );
});

test('rejects short passwords and blank names', () => {
  assert.equal(
    getSignUpValidationError({ name: 'Taylor', password: 'short', confirmPassword: 'short' }),
    'Use a password with at least 8 characters.',
  );
  assert.equal(
    getSignUpValidationError({ name: ' ', password: 'settleup1', confirmPassword: 'settleup1' }),
    'Enter your name.',
  );
});

test('accepts valid signup fields', () => {
  assert.equal(
    getSignUpValidationError({ name: 'Taylor', password: 'settleup1', confirmPassword: 'settleup1' }),
    '',
  );
});
