import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldRecenterMap } from '../src/mapViewport.js';

test('does not recenter for small GPS drift', () => {
  assert.equal(shouldRecenterMap([-95.93, 41.25], [-95.9295, 41.2504]), false);
});

test('recenters when the device has moved beyond the drift threshold', () => {
  assert.equal(shouldRecenterMap([-95.93, 41.25], [-95.928, 41.25]), true);
});

test('uses the shorter longitude distance across the date line', () => {
  assert.equal(shouldRecenterMap([179.9998, 0], [-179.9998, 0]), false);
});
