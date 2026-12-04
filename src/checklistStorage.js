const STORAGE_KEY = 'settleup.move-checklist';

export function createChecklistStorageKey(userId, moveStatus, startingPlace, destinationPlace) {
  const route = [userId, moveStatus, startingPlace, destinationPlace]
    .map((part) => String(part || ''));
  return `${STORAGE_KEY}.${encodeURIComponent(JSON.stringify(route))}`;
}

export function readChecklistProgress(storage, key, validStepIds) {
  const saved = storage.getItem(key);
  if (saved === null) return [];

  const parsed = JSON.parse(saved);
  if (!Array.isArray(parsed) || parsed.some((stepId) => typeof stepId !== 'string')) {
    throw new Error('Saved checklist progress has an invalid format.');
  }

  const validIds = new Set(validStepIds);
  return [...new Set(parsed)].filter((stepId) => validIds.has(stepId));
}

export function toggleChecklistStep(completedStepIds, stepId) {
  const updated = new Set(completedStepIds);
  if (updated.has(stepId)) updated.delete(stepId);
  else updated.add(stepId);
  return [...updated];
}
