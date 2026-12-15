import { useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Download,
  ExternalLink,
  Link2,
  Plus,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  buildMovePlanExport,
  calculateMoveBudget,
  EMPTY_MOVE_BUDGET,
  getTimelineDateRange,
  readMoveBudget,
  readSavedSources,
  readTimelinePreferences,
  validateSourceUrl,
} from './movePlanner.js';
import { translate, translateChecklistStep } from './locale.js';

const budgetFields = [
  { key: 'income', monthly: true },
  { key: 'rent', monthly: true },
  { key: 'utilities', monthly: true },
  { key: 'food', monthly: true },
  { key: 'transport', monthly: true },
  { key: 'phone', monthly: true },
  { key: 'healthcare', monthly: true },
  { key: 'otherMonthly', monthly: true },
  { key: 'savings', monthly: false },
  { key: 'travel', monthly: false },
  { key: 'deposit', monthly: false },
  { key: 'setup', monthly: false },
  { key: 'otherOneTime', monthly: false },
];

const phases = ['before', 'first30', 'last60'];

function initialValue(read, fallback) {
  try {
    return { value: read(), error: '' };
  } catch {
    return { value: fallback, error: 'Saved planner data could not be read. Correct or clear this data in browser storage before relying on it.' };
  }
}

function amountLabel(value, currency) {
  if (value === null || value === undefined) return '—';
  const amount = Number(value) || 0;
  if (!currency) return amount.toLocaleString();
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function phaseFor(step) {
  return phases.includes(step.phase) ? step.phase : 'first30';
}

function filePart(value) {
  return String(value || 'my-move')
    .normalize('NFKD')
    .replace(/[^\w-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'my-move';
}

export default function MovePlanner({
  storageKey,
  moveStatus,
  destination,
  steps,
  completedStepIds,
  onToggleStep,
  storageMessage,
  currency,
  locale,
  onSetupRoute,
}) {
  const t = (key) => translate(locale, key);
  const budgetKey = `${storageKey}.budget`;
  const sourcesKey = `${storageKey}.sources`;
  const timelineKey = `${storageKey}.timeline`;
  const validStepIds = steps.map((step) => step.id);
  const [budgetState, setBudgetState] = useState(() => initialValue(
    () => readMoveBudget(localStorage, budgetKey),
    { ...EMPTY_MOVE_BUDGET },
  ));
  const [sourcesState, setSourcesState] = useState(() => initialValue(
    () => readSavedSources(localStorage, sourcesKey),
    [],
  ));
  const [timelineState, setTimelineState] = useState(() => initialValue(
    () => readTimelinePreferences(localStorage, timelineKey, validStepIds),
    { targetDate: '', dueDates: {} },
  ));
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceType, setSourceType] = useState('official');
  const [sourceFormError, setSourceFormError] = useState('');
  const [exportError, setExportError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');

  function persist(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setSavedMessage('');
      return true;
    } catch {
      setSavedMessage(t('planner.saveError'));
      return false;
    }
  }

  function updateBudget(field, value) {
    const next = { ...budgetState.value, [field]: value };
    setBudgetState({ value: next, error: budgetState.error });
    persist(budgetKey, next);
  }

  function updateTimeline(next) {
    setTimelineState({ value: next, error: timelineState.error });
    persist(timelineKey, next);
  }

  function updateSources(next) {
    setSourcesState({ value: next, error: sourcesState.error });
    persist(sourcesKey, next);
  }

  function addSource(event) {
    event.preventDefault();
    setSourceFormError('');
    setSavedMessage('');
    const title = sourceTitle.trim();
    if (!title) {
      setSourceFormError(t('planner.sourceTitleRequired'));
      return;
    }
    let url;
    try {
      url = validateSourceUrl(sourceUrl);
    } catch (error) {
      setSourceFormError(error.message);
      return;
    }
    if (sourcesState.value.some((source) => source.url === url)) {
      setSourceFormError(t('planner.sourceDuplicate'));
      return;
    }
    const next = [{
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: title.slice(0, 120),
      url,
      type: sourceType,
      savedAt: new Date().toISOString(),
      reviewedOn: null,
    }, ...sourcesState.value];
    if (persist(sourcesKey, next)) {
      setSourcesState({ value: next, error: sourcesState.error });
      setSourceTitle('');
      setSourceUrl('');
      setSavedMessage(t('planner.sourceSaved'));
    }
  }

  function downloadPlan() {
    setExportError('');
    try {
      const contents = buildMovePlanExport({
        destination,
        moveStatus,
        steps,
        completedStepIds,
        budget: budgetState.value,
        currency,
        sources: sourcesState.value,
        targetDate: timelineState.value.targetDate,
        dueDates: timelineState.value.dueDates,
        locale,
      });
      const blob = new Blob([contents], { type: 'text/plain;charset=utf-8' });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `settleup-plan-${filePart(destination)}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      setExportError('The plan could not be prepared for download. Check saved planner data and try again.');
    }
  }

  let summary;
  let budgetError = '';
  try {
    summary = calculateMoveBudget(budgetState.value);
  } catch {
    budgetError = 'A budget amount is invalid. Enter non-negative numbers only.';
  }

  return (
    <section className="section-page move-planner-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> {t('planner.eyebrow')}</div>
          <h1>{t('planner.title')}</h1>
          <p>{t('planner.description')}</p>
        </div>
        <div className="section-hero-icon"><CalendarDays size={46} strokeWidth={1.35} /></div>
      </div>

      {moveStatus && destination ? (
        <>
          {storageMessage && <p className="move-planner-error" role="alert">{storageMessage}</p>}
          <div className="move-planner-toolbar">
            <div>
              <span className="section-kicker">{t('planner.destination')}</span>
              <strong>{destination}</strong>
            </div>
            <button type="button" className="primary-button" onClick={downloadPlan}>
              <Download size={16} /> {t('planner.export')}
            </button>
          </div>

          <section className="planner-panel" aria-labelledby="move-timeline-title">
            <div className="planner-panel-heading">
              <div className="title-icon budget-icon"><CalendarDays size={18} /></div>
              <div>
                <h2 id="move-timeline-title">{t('planner.timeline.title')}</h2>
                <p>{t('planner.timeline.body')}</p>
              </div>
            </div>
            <label className="input-label move-target-date" htmlFor="planner-target-date">
              {t('planner.targetDate')}
              <input
                id="planner-target-date"
                type="date"
                value={timelineState.value.targetDate}
                onChange={(event) => updateTimeline({
                  ...timelineState.value,
                  targetDate: event.target.value,
                })}
              />
            </label>
            <div className="move-timeline">
              {phases.map((phase) => {
                const phaseSteps = steps.filter((step) => phaseFor(step) === phase);
                return (
                  <section className="timeline-phase" key={phase} aria-labelledby={`phase-${phase}`}>
                    <div className="timeline-phase-heading">
                      <div>
                        <h3 id={`phase-${phase}`}>{t(`planner.phase.${phase}`)}</h3>
                        {timelineState.value.targetDate && (
                          <small>{phase === 'before' ? `${t('planner.beforePrefix')} ` : ''}
                            {getTimelineDateRange(timelineState.value.targetDate, phase, locale)}
                          </small>
                        )}
                      </div>
                      <span>{phaseSteps.filter((step) => completedStepIds.includes(step.id)).length}/{phaseSteps.length}</span>
                    </div>
                    {phaseSteps.length ? (
                      <div className="timeline-task-list">
                        {phaseSteps.map((step) => {
                          const complete = completedStepIds.includes(step.id);
                          const localizedStep = translateChecklistStep(locale, moveStatus, step);
                          return (
                            <article className={`timeline-task ${complete ? 'timeline-task-complete' : ''}`} key={step.id}>
                              <label className="timeline-task-check">
                                <input
                                  type="checkbox"
                                  checked={complete}
                                  aria-label={`${complete ? 'Uncheck' : 'Complete'} task: ${step.title}`}
                                  onChange={() => onToggleStep(step.id)}
                                />
                                <span><strong>{localizedStep.title}</strong><small>{localizedStep.detail}</small></span>
                              </label>
                              <label className="timeline-due-date">
                                <span>{t('planner.dueDate')}</span>
                                <input
                                  type="date"
                                  value={timelineState.value.dueDates[step.id] || ''}
                                  aria-label={`${t('planner.dueDate')}: ${localizedStep.title}`}
                                  onChange={(event) => updateTimeline({
                                    ...timelineState.value,
                                    dueDates: {
                                      ...timelineState.value.dueDates,
                                      [step.id]: event.target.value,
                                    },
                                  })}
                                />
                              </label>
                            </article>
                          );
                        })}
                      </div>
                    ) : <p className="muted-copy">{t('planner.noTasks')}</p>}
                  </section>
                );
              })}
            </div>
            {timelineState.error && <p className="move-planner-error" role="alert">{timelineState.error}</p>}
          </section>

          <section className="planner-panel" aria-labelledby="move-budget-title">
            <div className="planner-panel-heading">
              <div className="title-icon budget-icon"><Wallet size={18} /></div>
              <div>
                <h2 id="move-budget-title">{t('planner.budget.title')}</h2>
                <p>{t('planner.budget.body')}</p>
              </div>
            </div>
            <div className="move-budget-fields">
              {budgetFields.map(({ key, monthly }) => (
                <label className="input-label" htmlFor={`move-budget-${key}`} key={key}>
                  {t(`planner.${key}`)}
                  <span>{monthly
                    ? `${t('planner.monthlyUnit')} · ${currency || t('planner.yourCurrency')}`
                    : `${t('planner.oneTimeUnit')} · ${currency || t('planner.yourCurrency')}`}</span>
                  <input
                    id={`move-budget-${key}`}
                    type="number"
                    min="0"
                    step="any"
                    inputMode="decimal"
                    value={budgetState.value[key]}
                    onChange={(event) => updateBudget(key, event.target.value)}
                  />
                </label>
              ))}
            </div>
            {budgetError && <p className="move-planner-error" role="alert">{budgetError}</p>}
            {!budgetError && summary && (
              <dl className="move-budget-summary">
                <div><dt>{t('planner.monthlyCosts')}</dt><dd>{amountLabel(summary.monthlyExpenses, currency)}</dd></div>
                <div><dt>{t('planner.monthlyBalance')}</dt><dd>{amountLabel(summary.monthlyBalance, currency)}</dd></div>
                <div><dt>{t('planner.oneTimeCosts')}</dt><dd>{amountLabel(summary.oneTimeCosts, currency)}</dd></div>
                <div><dt>{t('planner.fundingGap')}</dt><dd>{amountLabel(summary.oneTimeFundingGap, currency)}</dd></div>
                {summary.savingsRunwayMonths !== null && (
                  <div><dt>{t('planner.runway')}</dt><dd>{summary.savingsRunwayMonths.toFixed(1)} {t('planner.months')}</dd></div>
                )}
              </dl>
            )}
            <p className="move-planner-footnote">{t('planner.budgetNote')}</p>
            {budgetState.error && <p className="move-planner-error" role="alert">{budgetState.error}</p>}
          </section>

          <section className="planner-panel" aria-labelledby="move-sources-title">
            <div className="planner-panel-heading">
              <div className="title-icon location-icon"><Link2 size={18} /></div>
              <div>
                <h2 id="move-sources-title">{t('planner.sources.title')}</h2>
                <p>{t('planner.sources.body')}</p>
              </div>
            </div>
            <form className="move-source-form" onSubmit={addSource}>
              <label className="input-label" htmlFor="planner-source-title">
                {t('planner.sourceTitle')}
                <input id="planner-source-title" maxLength={120} value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} />
              </label>
              <label className="input-label" htmlFor="planner-source-url">
                {t('planner.sourceUrl')}
                <input id="planner-source-url" type="url" required placeholder="https://…" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} />
              </label>
              <label className="input-label" htmlFor="planner-source-type">
                {t('planner.sourceType')}
                <select id="planner-source-type" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                  <option value="official">{t('planner.sourceOfficial')}</option>
                  <option value="community">{t('planner.sourceCommunity')}</option>
                  <option value="general">{t('planner.sourceGeneral')}</option>
                </select>
              </label>
              <button className="primary-button" type="submit"><Plus size={16} /> {t('planner.addSource')}</button>
            </form>
            {sourceFormError && <p className="move-planner-error" role="alert">{sourceFormError}</p>}
            {sourcesState.value.length ? (
              <ul className="saved-source-list">
                {sourcesState.value.map((source) => (
                  <li key={source.id}>
                    <div className="saved-source-main">
                      <strong>{source.title}</strong>
                      <small>{t(source.type === 'official' ? 'planner.sourceOfficial' : source.type === 'community' ? 'planner.sourceCommunity' : 'planner.sourceGeneral')}</small>
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        {source.url} <ExternalLink size={13} aria-hidden="true" />
                      </a>
                      <small>{source.reviewedOn ? `${t('planner.reviewedOn')}: ${source.reviewedOn}` : t('planner.notReviewed')}</small>
                    </div>
                    <div className="saved-source-actions">
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => updateSources(sourcesState.value.map((item) => item.id === source.id
                          ? { ...item, reviewedOn: new Date().toISOString().slice(0, 10) }
                          : item))}
                      >
                        <Check size={14} /> {t('planner.reviewed')}
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`${t('planner.removeSource')}: ${source.title}`}
                        onClick={() => updateSources(sourcesState.value.filter((item) => item.id !== source.id))}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="muted-copy">{t('planner.noSources')}</p>}
            {sourcesState.error && <p className="move-planner-error" role="alert">{sourcesState.error}</p>}
          </section>

          {savedMessage && <p className="move-planner-status" role="status">{savedMessage}</p>}
          {exportError && <p className="move-planner-error" role="alert">{exportError}</p>}
          <p className="move-planner-footnote"><ShieldCheck size={15} /> {t('planner.localNote')}</p>
          <p className="move-planner-footnote">{t('planner.translationNote')}</p>
          <p className="move-planner-footnote">{t('planner.exportNote')}</p>
        </>
      ) : (
        <section className="planner-panel move-planner-setup">
          <h2>{t('planner.setup.title')}</h2>
          <p>{t('planner.setup.body')}</p>
          <button type="button" className="primary-button" onClick={onSetupRoute}>
            {t('planner.setup.button')} <ArrowRight size={16} />
          </button>
        </section>
      )}
    </section>
  );
}
