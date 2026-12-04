import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSearchUsageStore } from '../server/searchUsageStore.js';

const currentMonth = () => new Date().toISOString().slice(0, 7);

test('does not count the warning response and atomically enforces the local limit', async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'settleup-usage-store-'));
  const usageFile = join(temporaryDirectory, 'usage.json');
  const store = createSearchUsageStore({ usageFile });

  try {
    await writeFile(usageFile, JSON.stringify({ month: currentMonth(), webSearches: 15 }), 'utf8');

    const warning = await store.reserve('local-user', 20, false);
    assert.equal(warning.decision.status, 'warning');
    assert.equal(warning.usage.webSearches, 15);

    await writeFile(usageFile, JSON.stringify({ month: currentMonth(), webSearches: 19 }), 'utf8');
    const reservations = await Promise.all([
      store.reserve('local-user', 20, true),
      store.reserve('local-user', 20, true),
    ]);

    assert.deepEqual(reservations.map((item) => item.decision.status).sort(), ['allow', 'limit']);
    assert.equal((await store.read('local-user')).webSearches, 20);
    assert.equal(JSON.parse(await readFile(usageFile, 'utf8')).webSearches, 20);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

test('uses a hashed user key and a Firestore transaction for independent cloud quotas', async () => {
  const records = new Map();
  let transactionQueue = Promise.resolve();
  const firestore = {
    collection(name) {
      return {
        doc(id) {
          if (name === 'monthlySearchUsage') assert.equal(id.length, 64);
          const key = `${name}/${id}`;
          return {
            id,
            key,
            async get() {
              return {
                exists: records.has(key),
                data: () => records.get(key),
              };
            },
          };
        },
      };
    },
    runTransaction(operation) {
      const result = transactionQueue.then(async () => {
        const writes = [];
        const transaction = {
          async get(document) {
            return {
              exists: records.has(document.key),
              data: () => records.get(document.key),
            };
          },
          set(document, data) {
            writes.push([document.key, data]);
          },
        };
        const value = await operation(transaction);
        for (const [id, data] of writes) records.set(id, data);
        return value;
      });
      transactionQueue = result.then(() => undefined, () => undefined);
      return result;
    },
  };
  const store = createSearchUsageStore({ firestore });
  const firstUser = 'firebase-uid-one';
  const secondUser = 'firebase-uid-two';

  const firstUserReservations = await Promise.all([
    store.reserve(firstUser, 1, true),
    store.reserve(firstUser, 1, true),
  ]);
  const secondUserReservation = await store.reserve(secondUser, 1, true);

  assert.deepEqual(firstUserReservations.map((item) => item.decision.status).sort(), ['allow', 'limit']);
  assert.equal(secondUserReservation.decision.status, 'allow');
  assert.equal(await store.read(firstUser).then((usage) => usage.webSearches), 1);
  assert.equal(await store.read(secondUser).then((usage) => usage.webSearches), 1);
  assert.equal(records.size, 2);
  assert.equal([...records.keys()].some((key) => key.includes(firstUser)), false);

  const firstBudgetReservation = await store.reserve('budget-user-one', 10, true, 1);
  const blockedByBudget = await store.reserve('budget-user-two', 10, true, 1);
  const disabledByDefault = await store.reserve('budget-user-three', 10, true, 0);

  assert.equal(firstBudgetReservation.decision.status, 'allow');
  assert.equal(blockedByBudget.decision.status, 'project-limit');
  assert.equal(disabledByDefault.decision.status, 'project-limit');
  assert.equal((await store.read('budget-user-two')).webSearches, 0);
  assert.equal(records.get('monthlySearchBudget/current').webSearches, 1);
});
