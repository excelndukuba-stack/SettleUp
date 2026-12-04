import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { evaluateWebSearchQuota } from './searchQuota.js';

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeUsage(data, month) {
  if (data === null || data === undefined) return { month, webSearches: 0 };
  if (typeof data !== 'object') {
    throw new Error('The search usage counter is invalid.');
  }
  if (data.month !== month) return { month, webSearches: 0 };
  if (!Number.isInteger(data.webSearches) || data.webSearches < 0) {
    throw new Error('The search usage counter is invalid.');
  }
  return { month, webSearches: data.webSearches };
}

function localSaveError(error) {
  const usageError = new Error('Could not securely save the search usage counter.');
  usageError.code = 'USAGE_SAVE_FAILED';
  usageError.cause = error;
  return usageError;
}

export function createSearchUsageStore({ usageFile, firestore }) {
  if (!usageFile && !firestore) throw new Error('A search usage store is required.');

  let localOperations = Promise.resolve();
  const withLocalLock = (operation) => {
    const result = localOperations.then(operation, operation);
    localOperations = result.then(() => undefined, () => undefined);
    return result;
  };

  async function readLocalUsage() {
    const month = currentMonth();
    let data;
    try {
      data = JSON.parse(await readFile(usageFile, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return { month, webSearches: 0 };
      throw error;
    }
    return normalizeUsage(data, month);
  }

  async function writeLocalUsage(usage) {
    await mkdir(dirname(usageFile), { recursive: true });
    await writeFile(usageFile, JSON.stringify(usage, null, 2), 'utf8');
  }

  function firestoreDocument(userId) {
    const documentId = createHash('sha256').update(userId).digest('hex');
    return firestore.collection('monthlySearchUsage').doc(documentId);
  }

  async function read(userId) {
    if (!firestore) return withLocalLock(readLocalUsage);
    if (!userId) throw new Error('A verified user is required for cloud search usage.');

    try {
      const snapshot = await firestoreDocument(userId).get();
      return normalizeUsage(snapshot.exists ? snapshot.data() : null, currentMonth());
    } catch (error) {
      const usageError = new Error('Cloud search usage is unavailable.');
      usageError.code = 'USAGE_UNAVAILABLE';
      usageError.cause = error;
      throw usageError;
    }
  }

  async function reserve(userId, limit, acknowledgedWarning, projectLimit = null) {
    if (firestore) {
      if (!userId) throw new Error('A verified user is required for cloud search usage.');
      try {
        return await firestore.runTransaction(async (transaction) => {
          const document = firestoreDocument(userId);
          const month = currentMonth();
          const projectDocument = firestore.collection('monthlySearchBudget').doc('current');
          const snapshot = await transaction.get(document);
          const usage = normalizeUsage(snapshot.exists ? snapshot.data() : null, month);
          let projectUsage = { month, webSearches: 0 };
          if (projectLimit !== null) {
            const projectSnapshot = await transaction.get(projectDocument);
            projectUsage = normalizeUsage(
              projectSnapshot.exists ? projectSnapshot.data() : null,
              month,
            );
            if (projectLimit === 0 || projectUsage.webSearches >= projectLimit) {
              return { decision: { status: 'project-limit' }, usage };
            }
          }
          const decision = evaluateWebSearchQuota({
            used: usage.webSearches,
            limit,
            acknowledgedWarning,
          });

          if (decision.status !== 'allow') return { decision, usage };

          const updatedUsage = { ...usage, webSearches: usage.webSearches + 1 };
          transaction.set(document, updatedUsage);
          if (projectLimit !== null) {
            transaction.set(projectDocument, {
              ...projectUsage,
              webSearches: projectUsage.webSearches + 1,
            });
          }
          return { decision, usage: updatedUsage };
        });
      } catch (error) {
        if (error.code === 'USAGE_UNAVAILABLE') throw error;
        const usageError = new Error('Cloud search usage could not be reserved.');
        usageError.code = 'USAGE_UNAVAILABLE';
        usageError.cause = error;
        throw usageError;
      }
    }

    return withLocalLock(async () => {
      const usage = await readLocalUsage();
      const decision = evaluateWebSearchQuota({
        used: usage.webSearches,
        limit,
        acknowledgedWarning,
      });
      if (decision.status !== 'allow') return { decision, usage };

      const updatedUsage = { ...usage, webSearches: usage.webSearches + 1 };
      try {
        await writeLocalUsage(updatedUsage);
      } catch (error) {
        throw localSaveError(error);
      }
      return { decision, usage: updatedUsage };
    });
  }

  return { read, reserve };
}
