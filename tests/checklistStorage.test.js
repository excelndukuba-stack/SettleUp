import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createChecklistStorageKey,
  readChecklistProgress,
  toggleChecklistStep,
} from '../src/checklistStorage.js';

test('checklist storage keys are isolated by account and route', () => {
  const first = createChecklistStorageKey('user-1', 'planning', 'Toronto', 'Omaha');

  assert.notEqual(first, createChecklistStorageKey('user-2', 'planning', 'Toronto', 'Omaha'));
  assert.notEqual(first, createChecklistStorageKey('user-1', 'moved', 'Toronto', 'Omaha'));
  assert.notEqual(first, createChecklistStorageKey('user-1', 'planning', 'Toronto', 'Denver'));
  assert.notEqual(
    createChecklistStorageKey('user.1', 'planning', 'A.B', 'C'),
    createChecklistStorageKey('user', '1.planning', 'A', 'B.C'),
  );
});

test('saved progress ignores duplicate and obsolete step IDs', () => {
  const storage = {
    getItem: () => JSON.stringify(['housing', 'housing', 'old-step']),
  };

  assert.deepEqual(readChecklistProgress(storage, 'key', ['housing', 'transport']), ['housing']);
});

test('invalid saved progress is surfaced instead of silently accepted', () => {
  const storage = { getItem: () => JSON.stringify({ housing: true }) };

  assert.throws(
    () => readChecklistProgress(storage, 'key', ['housing']),
    /invalid format/,
  );
});

test('toggling a task adds it and then removes it', () => {
  assert.deepEqual(toggleChecklistStep([], 'housing'), ['housing']);
  assert.deepEqual(toggleChecklistStep(['housing'], 'housing'), []);
});
