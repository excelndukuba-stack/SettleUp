import assert from 'node:assert/strict';
import test from 'node:test';
import { readInterfacePreferences } from '../src/interfacePreferences.js';

function storage(value) {
  return { getItem: () => value === undefined ? null : JSON.stringify(value) };
}

test('interface preferences default to English and standard motion/size', () => {
  assert.deepEqual(readInterfacePreferences(storage(), 'preferences'), {
    locale: 'en',
    textSize: 'normal',
    reduceMotion: false,
  });
});

test('supported language and accessibility choices are retained', () => {
  assert.deepEqual(readInterfacePreferences(storage({
    locale: 'ig',
    textSize: 'larger',
    reduceMotion: true,
  }), 'preferences'), {
    locale: 'ig',
    textSize: 'larger',
    reduceMotion: true,
  });
});

test('invalid saved accessibility values are surfaced', () => {
  assert.throws(
    () => readInterfacePreferences(storage({ locale: 'xx' }), 'preferences'),
    /not supported/,
  );
  assert.throws(
    () => readInterfacePreferences({ getItem: () => '{' }, 'preferences'),
    /invalid JSON/,
  );
});
