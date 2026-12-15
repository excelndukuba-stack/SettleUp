import { translate, translateChecklistStep } from './locale.js';

const STORAGE_PREFIX = 'settleup.move-planner';
const ALLOWED_SOURCE_TYPES = new Set(['official', 'community', 'general']);
const BUDGET_FIELDS = [
  'income',
  'rent',
  'utilities',
  'food',
  'transport',
  'phone',
  'healthcare',
  'otherMonthly',
  'savings',
  'travel',
  'deposit',
  'setup',
  'otherOneTime',
];

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const EMPTY_MOVE_BUDGET = Object.freeze(
  Object.fromEntries(BUDGET_FIELDS.map((field) => [field, ''])),
);

export function createMovePlannerStorageKey(userId, moveStatus, startingPlace, destinationPlace) {
  const route = [userId, moveStatus, startingPlace, destinationPlace]
    .map((part) => String(part || ''));
  return `${STORAGE_PREFIX}.${encodeURIComponent(JSON.stringify(route))}`;
}

function readJson(storage, key, fallback) {
  const saved = storage.getItem(key);
  if (saved === null) return fallback;
  try {
    return JSON.parse(saved);
  } catch {
    throw new Error('Saved move-planner data has invalid JSON.');
  }
}

export function readMoveBudget(storage, key) {
  const parsed = readJson(storage, key, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Saved budget has an invalid format.');
  }
  return Object.fromEntries(BUDGET_FIELDS.map((field) => {
    const value = parsed[field] ?? '';
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new Error('Saved budget has an invalid amount.');
    }
    const text = String(value);
    if (text !== '' && (!Number.isFinite(Number(text)) || Number(text) < 0)) {
      throw new Error('Saved budget has an invalid amount.');
    }
    return [field, text];
  }));
}

export function calculateMoveBudget(budget) {
  const amount = (field) => {
    const value = budget[field];
    if (value === '' || value === undefined || value === null) return 0;
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < 0) {
      throw new Error(`Budget field "${field}" must be a non-negative number.`);
    }
    return numeric;
  };
  const monthlyFields = [
    'rent',
    'utilities',
    'food',
    'transport',
    'phone',
    'healthcare',
    'otherMonthly',
  ];
  const oneTimeFields = ['travel', 'deposit', 'setup', 'otherOneTime'];
  const monthlyCostsEntered = monthlyFields.some((field) => budget[field] !== '' && budget[field] !== undefined && budget[field] !== null);
  const oneTimeCostsEntered = oneTimeFields.some((field) => budget[field] !== '' && budget[field] !== undefined && budget[field] !== null);
  const monthlyExpenses = monthlyCostsEntered
    ? monthlyFields.reduce((total, field) => total + amount(field), 0)
    : null;
  const oneTimeCosts = oneTimeCostsEntered
    ? oneTimeFields.reduce((total, field) => total + amount(field), 0)
    : null;
  const income = amount('income');
  const savings = amount('savings');
  const incomeEntered = budget.income !== '' && budget.income !== undefined && budget.income !== null;
  const savingsEntered = budget.savings !== '' && budget.savings !== undefined && budget.savings !== null;
  const monthlyBalance = incomeEntered && monthlyCostsEntered ? income - monthlyExpenses : null;
  return {
    monthlyExpenses,
    oneTimeCosts,
    monthlyBalance,
    savingsRunwayMonths: monthlyBalance !== null && monthlyBalance < 0 && savingsEntered
      ? savings / Math.abs(monthlyBalance)
      : null,
    oneTimeFundingGap: savingsEntered && oneTimeCostsEntered
      ? Math.max(0, oneTimeCosts - savings)
      : null,
  };
}

export function validateSourceUrl(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter a complete HTTPS source link.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Source links must use HTTPS and cannot contain credentials.');
  }
  return url.href;
}

export function normalizeSavedSources(sources) {
  if (!Array.isArray(sources)) throw new Error('Saved source list has an invalid format.');
  return sources.map((source) => {
    if (!source || typeof source !== 'object'
      || typeof source.id !== 'string'
      || typeof source.title !== 'string'
      || typeof source.url !== 'string'
      || typeof source.type !== 'string'
      || !ALLOWED_SOURCE_TYPES.has(source.type)
      || typeof source.savedAt !== 'string'
      || (source.reviewedOn !== null && typeof source.reviewedOn !== 'string')) {
      throw new Error('A saved source has an invalid format.');
    }
    return { ...source, url: validateSourceUrl(source.url) };
  });
}

export function readSavedSources(storage, key) {
  return normalizeSavedSources(readJson(storage, key, []));
}

export function readTimelinePreferences(storage, key, validStepIds) {
  const parsed = readJson(storage, key, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Saved timeline has an invalid format.');
  }
  const { targetDate = '', dueDates = {} } = parsed;
  if (typeof targetDate !== 'string' || (targetDate && !validDate(targetDate))) {
    throw new Error('Saved timeline date has an invalid format.');
  }
  if (!dueDates || typeof dueDates !== 'object' || Array.isArray(dueDates)) {
    throw new Error('Saved task dates have an invalid format.');
  }
  const validIds = new Set(validStepIds);
  const validDueDates = {};
  for (const [stepId, date] of Object.entries(dueDates)) {
    if (!validIds.has(stepId)) continue;
    if (typeof date !== 'string' || (date && !validDate(date))) {
      throw new Error('A saved task date has an invalid format.');
    }
    validDueDates[stepId] = date;
  }
  return { targetDate, dueDates: validDueDates };
}

export function buildMovePlanExport({
  destination,
  moveStatus,
  steps,
  completedStepIds,
  budget,
  currency,
  sources,
  targetDate,
  dueDates = {},
  locale = 'en',
}) {
  const completed = new Set(completedStepIds);
  const summary = calculateMoveBudget(budget);
  const t = (key) => translate(locale, key);
  const formatMoney = (value) => value === null
    ? t('planner.exportNotEntered')
    : `${currency || ''} ${value.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  })}`.trim();
  const enteredAmount = (value) => value === '' || value === undefined || value === null
    ? null
    : Number(value);
  const monthlyBudgetRows = ['income', 'rent', 'utilities', 'food', 'transport', 'phone', 'healthcare', 'otherMonthly']
    .map((field) => `${t(`planner.${field}`)}: ${formatMoney(enteredAmount(budget[field]))}`);
  const oneTimeBudgetRows = ['savings', 'travel', 'deposit', 'setup', 'otherOneTime']
    .map((field) => `${t(`planner.${field}`)}: ${formatMoney(enteredAmount(budget[field]))}`);
  const lines = [
    t('planner.exportTitle'),
    `${t('planner.exportDestination')}: ${destination || t('planner.exportNoDestination')}`,
    `${t('planner.exportStatus')}: ${moveStatus === 'moved' ? t('planner.exportMoved') : t('planner.exportPlanning')}`,
    `${t('planner.exportTargetDate')}: ${targetDate || t('planner.exportNoDate')}`,
    '',
    t('planner.exportChecklist'),
    ...steps.map((step) => {
      const localizedStep = translateChecklistStep(locale, moveStatus, step);
      const phase = step.phase || 'first30';
      return `${completed.has(step.id) ? '[x]' : '[ ]'} ${localizedStep.title} — ${localizedStep.detail} (${t('planner.exportPhase')}: ${t(`planner.phase.${phase}`)}${dueDates[step.id] ? `, ${t('planner.exportDue')}: ${dueDates[step.id]}` : ''})`;
    }),
    '',
    t('planner.exportBudget'),
    ...monthlyBudgetRows,
    `${t('planner.exportMonthlyCosts')}: ${formatMoney(summary.monthlyExpenses)}`,
    `${t('planner.exportMonthlyBalance')}: ${formatMoney(summary.monthlyBalance)}`,
    ...oneTimeBudgetRows,
    `${t('planner.exportOneTimeCosts')}: ${formatMoney(summary.oneTimeCosts)}`,
    `${t('planner.fundingGap')}: ${formatMoney(summary.oneTimeFundingGap)}`,
    '',
    t('planner.exportSources'),
    ...(sources.length
      ? sources.map((source) => `${source.title}\n${source.url}\n${t('planner.exportReviewed')}: ${source.reviewedOn || t('planner.exportNotReviewed')}\n${t('planner.exportClassification')}: ${t(source.type === 'official' ? 'planner.sourceOfficial' : source.type === 'community' ? 'planner.sourceCommunity' : 'planner.sourceGeneral')} (${t('planner.exportUserClassified')})`)
      : [t('planner.exportNoSources')]),
    '',
    t('planner.exportDisclaimer'),
    t('planner.exportGenerated'),
  ];
  return `${lines.join('\n')}\n`;
}

export function getTimelineDateRange(targetDate, phase, locale = 'en') {
  if (!targetDate) return '';
  const start = new Date(`${targetDate}T12:00:00`);
  if (Number.isNaN(start.getTime())) return '';
  const addDays = (date, days) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  };
  const languageTag = { es: 'es-ES', ig: 'ig-NG' }[locale] || 'en';
  const format = (date) => new Intl.DateTimeFormat(languageTag, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  if (phase === 'before') return format(start);
  if (phase === 'first30') return `${format(start)} – ${format(addDays(start, 29))}`;
  return `${format(addDays(start, 30))} – ${format(addDays(start, 89))}`;
}
