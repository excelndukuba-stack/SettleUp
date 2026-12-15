import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMovePlanExport,
  calculateMoveBudget,
  createMovePlannerStorageKey,
  EMPTY_MOVE_BUDGET,
  getTimelineDateRange,
  normalizeSavedSources,
  readMoveBudget,
  readSavedSources,
  readTimelinePreferences,
  validateSourceUrl,
} from '../src/movePlanner.js';
import { translateChecklistStep } from '../src/locale.js';

function createStorage(value) {
  return {
    getItem: () => value === undefined ? null : JSON.stringify(value),
  };
}

test('planner storage keys are isolated by user and route', () => {
  const first = createMovePlannerStorageKey('user-1', 'planning', 'Lagos', 'Dublin');
  assert.notEqual(first, createMovePlannerStorageKey('user-2', 'planning', 'Lagos', 'Dublin'));
  assert.notEqual(first, createMovePlannerStorageKey('user-1', 'moved', 'Lagos', 'Dublin'));
  assert.notEqual(first, createMovePlannerStorageKey('user-1', 'planning', 'Lagos', 'Cork'));
});

test('budget summary totals user-entered costs and reports shortfall runway', () => {
  const summary = calculateMoveBudget({
    income: '2500',
    rent: '1200',
    utilities: '150',
    food: '400',
    transport: '100',
    phone: '50',
    healthcare: '0',
    otherMonthly: '100',
    savings: '3000',
    travel: '700',
    deposit: '1200',
    setup: '300',
    otherOneTime: '100',
  });

  assert.equal(summary.monthlyExpenses, 2000);
  assert.equal(summary.monthlyBalance, 500);
  assert.equal(summary.oneTimeCosts, 2300);
  assert.equal(summary.oneTimeFundingGap, 0);
  assert.equal(summary.savingsRunwayMonths, null);
});

test('budget summary reports how long savings cover an estimated monthly shortfall', () => {
  const summary = calculateMoveBudget({
    income: '1800',
    rent: '1200',
    utilities: '200',
    food: '500',
    savings: '1200',
  });

  assert.equal(summary.monthlyBalance, -100);
  assert.equal(summary.savingsRunwayMonths, 12);
});

test('budget summary does not infer a balance or savings runway before inputs exist', () => {
  const summary = calculateMoveBudget({ rent: '1200' });
  assert.equal(summary.monthlyBalance, null);
  assert.equal(summary.oneTimeFundingGap, null);
  assert.equal(summary.savingsRunwayMonths, null);
});

test('budget storage rejects malformed values instead of silently resetting them', () => {
  assert.throws(
    () => readMoveBudget(createStorage({ rent: '-4' }), 'budget'),
    /invalid amount/,
  );
  assert.throws(
    () => readMoveBudget(createStorage({ rent: { amount: 4 } }), 'budget'),
    /invalid amount/,
  );
});

test('source links must use HTTPS and cannot embed credentials', () => {
  assert.equal(validateSourceUrl('https://example.gov/help'), 'https://example.gov/help');
  assert.throws(() => validateSourceUrl('http://example.gov'), /HTTPS/);
  assert.throws(() => validateSourceUrl('https://user:pass@example.gov'), /credentials/);
});

test('saved source data validates classification and reviewed date shape', () => {
  assert.deepEqual(normalizeSavedSources([{
    id: 'source-1',
    title: 'City services',
    url: 'https://example.gov/services',
    type: 'official',
    savedAt: '2026-01-01T00:00:00.000Z',
    reviewedOn: null,
  }]).map((source) => source.type), ['official']);
  assert.throws(
    () => readSavedSources(createStorage([{ type: 'verified', id: '1' }]), 'sources'),
    /invalid format/,
  );
});

test('timeline preferences retain only current checklist IDs', () => {
  const timeline = readTimelinePreferences(
    createStorage({
      targetDate: '2027-01-10',
      dueDates: { housing: '2027-01-01', obsolete: '2027-01-02' },
    }),
    'timeline',
    ['housing'],
  );
  assert.deepEqual(timeline, {
    targetDate: '2027-01-10',
    dueDates: { housing: '2027-01-01' },
  });
  assert.throws(
    () => readTimelinePreferences(createStorage({ targetDate: 'soon' }), 'timeline', []),
    /invalid format/,
  );
});

test('timeline date ranges use move date boundaries', () => {
  assert.equal(getTimelineDateRange('', 'first30'), '');
  assert.match(getTimelineDateRange('2027-01-10', 'first30'), /Jan 10, 2027 – Feb 8, 2027/);
  assert.match(getTimelineDateRange('2027-01-10', 'last60'), /Feb 9, 2027 – Apr 9, 2027/);
});

test('export includes completion, estimates, source review state, and a caution', () => {
  const text = buildMovePlanExport({
    destination: 'Dublin',
    moveStatus: 'planning',
    steps: [{ id: 'housing', title: 'Estimate housing', detail: 'Compare costs.' }],
    completedStepIds: ['housing'],
    budget: { income: '1000', rent: '500' },
    currency: 'EUR',
    sources: [{
      title: 'City services',
      url: 'https://example.gov/services',
      reviewedOn: null,
      type: 'official',
    }],
    targetDate: '2027-01-10',
  });

  assert.match(text, /\[x\] Estimate housing/);
  assert.match(text, /Estimated monthly expenses: EUR 500/);
  assert.match(text, /Reviewed by you: Not marked as reviewed/);
  assert.match(text, /not independently verified/);
  assert.match(text, /Estimated monthly expenses: EUR 500/);
});

test('planner checklist and download use the selected Spanish translation', () => {
  const step = translateChecklistStep('es', 'planning', {
    id: 'housing-costs',
    title: 'Estimate housing and move-in costs',
    detail: 'Compare rent, deposits, utilities, and temporary accommodation.',
  });
  assert.equal(step.title, 'Estima los gastos de vivienda y entrada');

  const text = buildMovePlanExport({
    destination: 'Madrid',
    moveStatus: 'planning',
    steps: [{ id: 'housing-costs', ...step }],
    completedStepIds: [],
    budget: { ...EMPTY_MOVE_BUDGET },
    currency: 'EUR',
    sources: [],
    targetDate: '',
    locale: 'es',
  });
  assert.match(text, /MI PLAN DE MUDANZA/);
  assert.match(text, /Estima los gastos de vivienda y entrada/);
  assert.match(text, /No ingresado/);
});
