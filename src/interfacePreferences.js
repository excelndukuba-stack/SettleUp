import { SUPPORTED_LOCALES } from './locale.js';

export const DEFAULT_INTERFACE_PREFERENCES = Object.freeze({
  locale: 'en',
  textSize: 'normal',
  reduceMotion: false,
});

export function readInterfacePreferences(storage, key) {
  const saved = storage.getItem(key);
  if (saved === null) return { ...DEFAULT_INTERFACE_PREFERENCES };

  let parsed;
  try {
    parsed = JSON.parse(saved);
  } catch {
    throw new Error('Saved accessibility preferences have invalid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Saved accessibility preferences have an invalid format.');
  }
  const locales = new Set(SUPPORTED_LOCALES.map(({ id }) => id));
  if (parsed.locale !== undefined && !locales.has(parsed.locale)) {
    throw new Error('Saved interface language is not supported.');
  }
  if (parsed.textSize !== undefined && !['normal', 'large', 'larger'].includes(parsed.textSize)) {
    throw new Error('Saved text size is not supported.');
  }
  if (parsed.reduceMotion !== undefined && typeof parsed.reduceMotion !== 'boolean') {
    throw new Error('Saved motion preference has an invalid format.');
  }
  return {
    locale: parsed.locale ?? DEFAULT_INTERFACE_PREFERENCES.locale,
    textSize: parsed.textSize ?? DEFAULT_INTERFACE_PREFERENCES.textSize,
    reduceMotion: parsed.reduceMotion ?? DEFAULT_INTERFACE_PREFERENCES.reduceMotion,
  };
}
