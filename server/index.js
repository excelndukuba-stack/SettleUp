import dotenv from 'dotenv';
import { applicationDefault, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import {
  formatSourcePageDate,
  isGovernmentDomain,
  prioritizeOfficialSources,
} from './sourceMetadata.js';
import { createApiSecurityMiddleware } from './apiSecurity.js';
import { createSearchUsageStore } from './searchUsageStore.js';
import express from 'express';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: '.env.local' });

const app = express();
app.disable('x-powered-by');
const productionMode = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
const firebaseAuthEnabled = productionMode || process.env.API_AUTH_MODE === 'firebase';
const configuredPort = Number(process.env.PORT || process.env.API_PORT || 3001);
if (!Number.isInteger(configuredPort) || configuredPort < 1 || configuredPort > 65535) {
  throw new Error('PORT must be a valid TCP port.');
}
const port = configuredPort;
const host = productionMode ? '0.0.0.0' : '127.0.0.1';
const photonBaseUrl = process.env.PHOTON_BASE_URL || 'https://photon.komoot.io';
const ollamaBaseUrl = productionMode
  ? ''
  : process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL || 'qwen3:4b';
const parsedSearchLimit = Number.parseInt(process.env.FREE_MONTHLY_SEARCH_LIMIT || '20', 10);
const freeSearchLimit = Number.isFinite(parsedSearchLimit) ? Math.max(0, parsedSearchLimit) : 0;
const parsedProjectSearchLimit = Number.parseInt(process.env.PROJECT_MONTHLY_SEARCH_LIMIT || '0', 10);
const projectSearchLimit = Number.isFinite(parsedProjectSearchLimit)
  ? Math.max(0, parsedProjectSearchLimit)
  : 0;
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const usageFile = process.env.SETTLEUP_USAGE_FILE || join(projectRoot, '.settleup-data', 'usage.json');
let firebaseAdminApp = null;
let firestore = null;
let verifyIdToken;
let verifyAppCheckToken;

if (firebaseAuthEnabled) {
  const projectId = process.env.FIREBASE_PROJECT_ID
    || process.env.GOOGLE_CLOUD_PROJECT
    || process.env.GCLOUD_PROJECT;
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID must be configured for production API authentication.');
  const expectedFirebaseAppId = process.env.FIREBASE_APP_ID;
  if (!expectedFirebaseAppId) throw new Error('FIREBASE_APP_ID must be configured for production App Check.');

  const credential = applicationDefault();
  await credential.getAccessToken();
  firebaseAdminApp = getApps().length
    ? getApp()
    : initializeApp({ credential, projectId });
  verifyIdToken = (token) => getAuth(firebaseAdminApp).verifyIdToken(token, true);
  verifyAppCheckToken = async (token) => {
    const appCheckToken = await getAppCheck(firebaseAdminApp).verifyToken(token);
    if (appCheckToken.appId !== expectedFirebaseAppId) {
      throw Object.assign(new Error('The App Check token belongs to a different Firebase app.'), {
        code: 'app-check/invalid-token',
      });
    }
    return appCheckToken;
  };
  firestore = getFirestore(firebaseAdminApp);
}

const usageStore = createSearchUsageStore({ usageFile, firestore });
const photonCache = new Map();
const currencyRateCache = new Map();
let photonQueue = Promise.resolve();
let lastPhotonRequestAt = 0;

app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});
app.use('/api', createApiSecurityMiddleware({
  enabled: firebaseAuthEnabled,
  verifyIdToken,
  verifyAppCheckToken,
}));
app.use(express.json({ limit: '16kb' }));

function jsonResponse(res, status, code, message, extra = {}) {
  return res.status(status).json({ error: { code, message }, ...extra });
}

function clampText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function usageStatus(used) {
  const remaining = Math.max(0, freeSearchLimit - used);
  const warningThreshold = freeSearchLimit > 0
    ? Math.max(1, Math.ceil(freeSearchLimit * 0.8))
    : 0;
  return {
    plan: 'free',
    used,
    limit: freeSearchLimit,
    remaining,
    warning: freeSearchLimit > 0 && used >= warningThreshold,
    searchConfigured: Boolean(process.env.BRAVE_SEARCH_API_KEY),
    localModel: productionMode ? '' : ollamaModel,
    premiumAvailable: false,
  };
}

function sendQuotaGate(res, decision, fallbackStatus, mayUseFallbackSearch = false) {
  if (decision.status === 'project-limit') {
    jsonResponse(
      res,
      429,
      'PROJECT_SEARCH_BUDGET_REACHED',
      'Web search is paused because the project monthly safety budget has been reached. No additional search was made.',
      fallbackStatus,
    );
    return true;
  }
  if (decision.status === 'disabled') {
    jsonResponse(res, 403, 'WEB_SEARCH_DISABLED', 'Current web searches are disabled until a monthly limit is configured.', fallbackStatus);
    return true;
  }
  if (decision.status === 'limit') {
    jsonResponse(res, 429, 'FREE_SEARCH_LIMIT_REACHED', 'The free monthly web-search limit has been reached. No additional search was made.', fallbackStatus);
    return true;
  }
  if (decision.status === 'warning') {
    res.status(409).json({
      error: {
        code: 'FREE_SEARCH_WARNING',
        message: mayUseFallbackSearch
          ? `This lookup may use one or more of your last ${decision.remaining} free web searches this month. Continue?`
          : `This lookup will use one of your last ${decision.remaining} free web searches this month. Continue?`,
      },
      ...fallbackStatus,
      skipLocalAi: true,
    });
    return true;
  }
  return false;
}

function normalizeFeature(feature) {
  const coordinates = feature?.geometry?.coordinates;
  const props = feature?.properties || {};
  const longitude = Number(coordinates?.[0]);
  const latitude = Number(coordinates?.[1]);
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;

  const name = props.name || props.city || props.state || props.country || 'Selected place';
  const details = [props.city, props.state, props.country]
    .filter((part, index, parts) => part && part !== name && parts.indexOf(part) === index);
  const label = [name, ...details].join(', ');

  return {
    id: String(feature.properties?.osm_id || `${longitude},${latitude}`),
    label,
    country: props.country || '',
    countryCode: String(props.countrycode || '').toUpperCase(),
    center: [longitude, latitude],
  };
}

async function photonRequest(key, url) {
  const cached = photonCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const request = photonQueue.then(async () => {
    const wait = Math.max(0, 1000 - (Date.now() - lastPhotonRequestAt));
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastPhotonRequestAt = Date.now();
    const response = await fetch(url, {
      headers: { 'User-Agent': 'SettleUp/0.1 (local development)' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Photon returned ${response.status}`);
    return response.json();
  });
  photonQueue = request.catch(() => undefined);
  const data = await request;
  if (photonCache.size >= 300) photonCache.delete(photonCache.keys().next().value);
  photonCache.set(key, { data, expiresAt: Date.now() + 60 * 60 * 1000 });
  return data;
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/usage', async (req, res) => {
  try {
    const usage = await usageStore.read(req.apiUser.uid);
    res.json(usageStatus(usage.webSearches));
  } catch {
    jsonResponse(res, 503, 'USAGE_UNAVAILABLE', 'Search usage is temporarily unavailable.');
  }
});

app.post('/api/locations/search', async (req, res) => {
  const query = clampText(req.body?.query, 120);
  if (query.length < 2) {
    return jsonResponse(res, 400, 'LOCATION_QUERY_TOO_SHORT', 'Enter at least two characters to search for a place.');
  }

  try {
    const url = new URL('/api/', photonBaseUrl);
    url.searchParams.set('q', query);
    url.searchParams.set('limit', '6');
    url.searchParams.set('lang', 'en');
    const result = await photonRequest(`search:${query.toLowerCase()}`, url);
    res.json({ places: (result.features || []).map(normalizeFeature).filter(Boolean) });
  } catch (error) {
    console.error('Place search failed:', error.message);
    jsonResponse(res, 502, 'PLACE_SEARCH_FAILED', 'Place search is temporarily unavailable. Try again or enter a different location.');
  }
});

app.post('/api/locations/reverse', async (req, res) => {
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    return jsonResponse(res, 400, 'INVALID_COORDINATES', 'The location coordinates are invalid.');
  }

  const roundedLat = latitude.toFixed(3);
  const roundedLon = longitude.toFixed(3);
  try {
    const url = new URL('/reverse', photonBaseUrl);
    url.searchParams.set('lat', roundedLat);
    url.searchParams.set('lon', roundedLon);
    url.searchParams.set('lang', 'en');
    const result = await photonRequest(`reverse:${roundedLat}:${roundedLon}`, url);
    const place = normalizeFeature(result.features?.[0]);
    if (!place) return jsonResponse(res, 404, 'PLACE_NOT_FOUND', 'No nearby place name was found.');
    res.json({ place });
  } catch (error) {
    console.error('Reverse geocoding failed:', error.message);
    jsonResponse(res, 502, 'REVERSE_GEOCODING_FAILED', 'Could not look up a place name for this location.');
  }
});

app.get('/api/currency/rate', async (req, res) => {
  const base = clampText(req.query.from, 3).toUpperCase();
  const quote = clampText(req.query.to, 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote)) {
    return jsonResponse(res, 400, 'INVALID_CURRENCY_CODE', 'Enter valid three-letter currency codes.');
  }
  if (base === quote) return res.json({ base, quote, rate: 1, date: new Date().toISOString().slice(0, 10) });

  const cacheKey = `${base}:${quote}`;
  const cached = currencyRateCache.get(cacheKey);
  if (req.query.refresh !== 'true' && cached && cached.expiresAt > Date.now()) return res.json(cached.data);

  try {
    const response = await fetch(`https://api.frankfurter.dev/v2/rate/${base.toLowerCase()}/${quote.toLowerCase()}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Frankfurter returned ${response.status}`);
    const data = await response.json();
    const rate = Number(data.rate);
    if (!Number.isFinite(rate) || rate <= 0 || data.base !== base || data.quote !== quote || typeof data.date !== 'string') {
      throw new Error('Frankfurter returned an invalid exchange rate.');
    }

    const rateData = { base, quote, rate, date: data.date };
    if (currencyRateCache.size >= 300) currencyRateCache.delete(currencyRateCache.keys().next().value);
    currencyRateCache.set(cacheKey, { data: rateData, expiresAt: Date.now() + 60 * 60 * 1000 });
    res.json(rateData);
  } catch (error) {
    console.error('Currency conversion rate lookup failed:', error.message);
    jsonResponse(res, 502, 'CURRENCY_RATE_UNAVAILABLE', 'The latest reference rate could not be loaded. Try again later.');
  }
});

async function getOllamaModel() {
  if (!ollamaBaseUrl) throw new Error('Hosted AI is not configured for this deployment.');
  let response;
  try {
    response = await fetch(new URL('/api/tags', ollamaBaseUrl), {
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    throw new Error(`Ollama could not be reached at ${ollamaBaseUrl}. Start Ollama, then run: ollama pull ${ollamaModel}.`);
  }
  if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}.`);
  const data = await response.json();
  const models = data.models || [];
  if (!models.some((model) => model.name === ollamaModel || model.name.startsWith(`${ollamaModel}:`))) {
    throw new Error(`The local model ${ollamaModel} is not installed. Run: ollama pull ${ollamaModel}.`);
  }
}

async function requestOllamaChat(messages, { format, temperature = 0.2 } = {}) {
  const body = {
    model: ollamaModel,
    stream: false,
    think: false,
    options: { temperature, num_predict: 320 },
    messages,
  };
  if (format) body.format = format;

  const response = await fetch(new URL('/api/chat', ollamaBaseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw new Error(`Local AI returned ${response.status}.`);
  const data = await response.json();
  const answer = clampText(data.message?.content, 6000);
  if (!answer) throw new Error('The local AI returned an empty answer.');
  return answer;
}

async function getOllamaSearchPlan({ category, question, location, origin = '' }) {
  const content = await requestOllamaChat([
    {
      role: 'system',
      content: 'You are SettleUp search running locally. Answer from stable general knowledge only. Never invent or name local venues, businesses, services, addresses, prices, hours, events, job openings, laws, eligibility rules, or links. If a question needs current, location-specific, available, official, or verifiable information, set needsWebSearch to true. If unsure, set it to true. When true, give only a short, broadly applicable next step; do not mention searches, missing information, or your capabilities. When false, give concise useful guidance in under 100 words without unsupported local claims. Return only a JSON object with exactly two fields: answer (a string) and needsWebSearch (a boolean). Do not use markdown or add other fields.',
    },
    {
      role: 'user',
      content: [
        `Search category: ${category}`,
        `Question: ${question}`,
        `Selected location: ${location || 'not provided'}`,
        `Starting location: ${origin || 'not provided'}`,
      ].join('\n'),
    },
  ], { format: 'json', temperature: 0.1 });

  let plan;
  try {
    plan = JSON.parse(content);
  } catch {
    throw new Error('The local AI returned an invalid search decision.');
  }
  if (!plan || typeof plan.needsWebSearch !== 'boolean' || typeof plan.answer !== 'string') {
    throw new Error('The local AI returned an incomplete search decision.');
  }

  const answer = clampText(plan.answer, 6000);
  if (!answer) throw new Error('The local AI returned an empty search answer.');
  return { answer, needsWebSearch: plan.needsWebSearch };
}

async function createGuideAnswer(question, origin, destination, sources = []) {
  const context = sources.length
    ? `\n\nCurrent web sources (cite only these with [number]):\n${sources.map((source) => `[${source.id}] ${source.title}\nPage date: ${source.pageDate || 'not supplied by the search provider'}\n${source.description}\n${source.url}`).join('\n\n')}`
    : '';
  const userPrompt = [
    `Current or starting location: ${origin || 'not provided'}.`,
    `Location being explored: ${destination || 'not provided'}.`,
    `Question: ${question}`,
    context,
  ].join('\n');

  return requestOllamaChat([
    {
      role: 'system',
      content: 'You are SettleUp, a practical guide for people settling in a new place. Give concise, actionable checklists of no more than five bullets and under 120 words. Return only the answer, not internal reasoning. For immigration, legal, employment, housing, or benefits questions, distinguish general information from advice and tell the user to confirm current rules with the relevant official authority. Never invent requirements, links, or citations. If web sources are provided, cite claims with their [number], prefer official government, consular, and public-service sources, and avoid treating missing page dates as current. If no sources are provided, clearly say the guidance is general and not verified for the selected location; do not present guesses as current local facts. Do not ask for passport numbers, account credentials, or other sensitive personal details.',
    },
    { role: 'user', content: userPrompt },
  ], { temperature: 0.2 });
}

async function searchWeb(query) {
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    const error = new Error('Web search is not configured.');
    error.code = 'WEB_SEARCH_NOT_CONFIGURED';
    throw error;
  }

  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', '6');
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': process.env.BRAVE_SEARCH_API_KEY,
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const error = new Error(`Web search returned ${response.status}.`);
    error.code = response.status === 429 ? 'WEB_SEARCH_LIMIT_REACHED' : 'WEB_SEARCH_FAILED';
    throw error;
  }
  const data = await response.json();
  return (data.web?.results || [])
    .map((result) => {
      if (typeof result.url !== 'string') return null;
      let url;
      try {
        url = new URL(result.url);
      } catch {
        return null;
      }
      if (url.protocol !== 'https:' || url.username || url.password) return null;
      const domain = url.hostname.toLowerCase().replace(/^www\./, '');
      return {
        title: clampText(result.title, 180),
        url: url.href,
        domain,
        isGovernmentSource: isGovernmentDomain(domain),
        description: clampText(result.description || result.extra_snippets?.[0] || '', 500),
        pageDate: formatSourcePageDate(result.page_age),
      };
    })
    .filter(Boolean)
    .slice(0, 6)
    .map((result, index) => ({ ...result, id: index + 1 }));
}

function buildResourceSearchQueries(category, topic, location) {
  const primary = {
    housing: `${topic} in ${location} local housing authority official tenant resources trusted rental listings`,
    jobs: `${topic} in ${location} official employer careers local workforce services established job boards`,
    'employment-support': `${topic} in ${location} local government workforce official employment support established nonprofit`,
    learning: `${topic} in ${location} official local government public agencies trusted community organizations`,
    community: `${topic} in ${location} official city county services public facilities libraries transit established nonprofits`,
  }[category];
  const governmentFallback = {
    housing: `official government housing policy tenant rights rental assistance housing taxes in ${location}`,
    jobs: `official government employment services worker rights work eligibility income taxes in ${location}`,
    'employment-support': `official government workforce centers employment services newcomer career support in ${location}`,
    learning: `${topic} official government laws policies taxes public services in ${location}`,
    community: `official local government services public facilities libraries public transport community support in ${location}`,
  }[category];
  const fallbackLabel = {
    housing: 'Government housing policy and tenant resources',
    jobs: 'Government employment, worker-rights, and tax resources',
    'employment-support': 'Government employment and workforce-support resources',
    learning: 'Government information related to this topic',
    community: 'Local government services and community resources',
  }[category];

  return {
    primary: primary.slice(0, 500),
    governmentFallback: governmentFallback.slice(0, 500),
    fallbackLabel,
  };
}

function needsCurrentResourceSearch(category, topic) {
  if (['housing', 'jobs', 'employment-support', 'community'].includes(category)) return true;
  return /\b(current|latest|today|available|availability|listing|listings|opening|openings|local|regulations?|requirements?|eligibility|benefits?|licen[cs]e|permit|routes?|fares|schedules?|hours|addresses?|events?|services?|nearby|near me|where can i find|things to do|places to visit|parks?|museums?|restaurants?|libraries?|hospitals?|clinics?)\b/i.test(topic);
}

function getGeneralSearchGuidance(category) {
  const guidance = {
    housing: 'Compare the full cost, lease terms, and what is included. Verify the property and any payment request through the property manager’s official contact details before sharing documents or money.',
    jobs: 'Use an employer’s official careers page or an established job board. Check work eligibility, credentials, pay, and conditions, and confirm the opening with the employer before applying.',
    'employment-support': 'Start with official workforce services and established community organizations. Ask about eligibility, appointments, language support, and documents to bring.',
    learning: 'For rules, services, schedules, or local activities, start with the relevant official agency or established community organization. Confirm dates, requirements, fees, and eligibility directly before acting.',
    community: 'Check official city service directories, public libraries, community centers, and established nonprofits. Confirm hours, location, and eligibility directly before visiting.',
    'settling-in guide': 'Start with the relevant official local agency and trusted community organizations. Verify dates, requirements, fees, and contact details directly before acting.',
  };
  return `${guidance[category] || guidance.learning} This is general guidance, not verified information for your selected location.`;
}

async function handleResourceSearch(req, res, categoryOverride) {
  const topic = clampText(req.body?.topic, 180);
  const location = clampText(req.body?.location, 120);
  const category = categoryOverride || clampText(req.body?.category, 32);
  const requestWebSearch = req.body?.requestWebSearch === true;
  const acknowledgedWarning = req.body?.acknowledgedWarning === true;
  const reuseLocalPlan = requestWebSearch && req.body?.skipLocalAi === true;
  const categories = new Set(['housing', 'jobs', 'employment-support', 'learning', 'community']);
  if (!topic) return jsonResponse(res, 400, 'RESOURCE_SEARCH_TOPIC_REQUIRED', 'Enter a topic to search.');
  if (!location) return jsonResponse(res, 400, 'RESOURCE_SEARCH_LOCATION_REQUIRED', 'Choose a location before searching.');
  if (!categories.has(category)) return jsonResponse(res, 400, 'RESOURCE_SEARCH_CATEGORY_INVALID', 'Choose a supported search category.');

  let usage;
  try {
    usage = await usageStore.read(req.apiUser.uid);
  } catch {
    return jsonResponse(res, 503, 'USAGE_UNAVAILABLE', 'Search usage is temporarily unavailable. No web search was made.');
  }

  let answer = clampText(req.body?.localAnswer, 6000);
  let localAiFailed = reuseLocalPlan && req.body?.localAiFailed === true;
  let needsWebSearch = reuseLocalPlan;
  if (!reuseLocalPlan && category === 'learning') {
    needsWebSearch = true;
    answer = getGeneralSearchGuidance(category);
  } else if (!reuseLocalPlan) {
    try {
      await getOllamaModel();
      const plan = await getOllamaSearchPlan({ category, question: topic, location });
      needsWebSearch = plan.needsWebSearch || needsCurrentResourceSearch(category, topic);
      answer = needsWebSearch ? getGeneralSearchGuidance(category) : plan.answer;
    } catch (error) {
      console.error('Ollama resource search failed:', error.message);
      localAiFailed = true;
      needsWebSearch = true;
    }
  }

  if (!requestWebSearch && localAiFailed) {
    return res.json({
      topic,
      location,
      category,
      answer: getGeneralSearchGuidance(category),
      sources: [],
      fallbackUsed: false,
      localAiFailed: true,
      needsWebSearch: true,
      searchProvider: 'general-guidance',
      usage: usageStatus(usage.webSearches),
    });
  }

  if (!requestWebSearch) {
    return res.json({
      topic,
      location,
      category,
      answer,
      sources: [],
      fallbackUsed: false,
      localAiFailed: false,
      needsWebSearch,
      searchProvider: 'ollama',
      usage: usageStatus(usage.webSearches),
    });
  }

  const fallbackStatus = {
    answer,
    localAiFailed,
    needsWebSearch: true,
    searchProvider: localAiFailed ? 'brave-fallback' : 'ollama',
    usage: usageStatus(usage.webSearches),
  };
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    return jsonResponse(
      res,
      503,
      'RESOURCE_SEARCH_NOT_CONFIGURED',
      'Current web sources are not configured yet.',
      fallbackStatus,
    );
  }
  let reservation;
  try {
    reservation = await usageStore.reserve(
      req.apiUser.uid,
      freeSearchLimit,
      acknowledgedWarning,
      productionMode ? projectSearchLimit : null,
    );
  } catch {
    return jsonResponse(res, 503, 'USAGE_UNAVAILABLE', 'Search usage is temporarily unavailable. No web search was made.', fallbackStatus);
  }
  usage = reservation.usage;
  if (sendQuotaGate(res, reservation.decision, { ...fallbackStatus, usage: usageStatus(usage.webSearches) }, true)) return;

  let searchCounted = true;
  let sources = [];
  let fallbackUsed = false;
  let fallbackSkippedByQuota = false;
  try {
    const queries = buildResourceSearchQueries(category, topic, location);
    sources = await searchWeb(queries.primary);
    if (sources.length === 0) {
      const fallbackReservation = await usageStore.reserve(
        req.apiUser.uid,
        freeSearchLimit,
        true,
        productionMode ? projectSearchLimit : null,
      );
      usage = fallbackReservation.usage;
      if (fallbackReservation.decision.status === 'allow') {
        const governmentSources = await searchWeb(queries.governmentFallback);
        sources = governmentSources.filter((source) => source.isGovernmentSource);
        fallbackUsed = true;
      } else {
        fallbackSkippedByQuota = ['limit', 'project-limit'].includes(fallbackReservation.decision.status);
      }
    }
    sources = prioritizeOfficialSources(sources);
    sources = sources.map((source, index) => ({ ...source, id: index + 1 }));
    res.json({
      topic,
      location,
      category,
      answer: localAiFailed ? 'Here are current sources you can review. Verify important details with the original source.' : answer,
      sources,
      fallbackUsed,
      fallbackSkippedByQuota,
      fallbackLabel: fallbackUsed ? queries.fallbackLabel : '',
      localAiFailed,
      needsWebSearch: true,
      searchProvider: localAiFailed ? 'brave-fallback' : 'ollama+brave',
      usage: usageStatus(usage.webSearches),
    });
  } catch (error) {
    console.error('In-app resource search failed:', error.message);
    const code = error.code || 'WEB_SEARCH_FAILED';
    const status = code === 'WEB_SEARCH_NOT_CONFIGURED' ? 503
      : code === 'WEB_SEARCH_LIMIT_REACHED' ? 429
        : code === 'USAGE_SAVE_FAILED' ? 500
          : code === 'USAGE_UNAVAILABLE' ? 503 : 502;
    const message = code === 'WEB_SEARCH_NOT_CONFIGURED'
      ? 'Current web sources are not configured yet.'
      : code === 'USAGE_SAVE_FAILED'
        ? error.message
        : searchCounted
          ? 'The web lookup did not complete. Its use is reflected in the monthly counter.'
          : 'The web lookup did not complete.';
    jsonResponse(res, status, code, message, {
      answer: localAiFailed ? '' : answer,
      sources,
      fallbackUsed,
      fallbackSkippedByQuota,
      localAiFailed,
      needsWebSearch: true,
      searchProvider: localAiFailed ? 'brave-fallback' : 'ollama',
      usage: usageStatus(usage.webSearches),
    });
  }
}

app.post('/api/resources/search', (req, res) => handleResourceSearch(req, res));
app.post('/api/knowledge/search', (req, res) => handleResourceSearch(req, res, 'learning'));

app.post('/api/guide', async (req, res) => {
  const question = clampText(req.body?.question, 1200);
  const origin = clampText(req.body?.origin, 120);
  const destination = clampText(req.body?.destination, 120);
  const requestWebSearch = req.body?.requestWebSearch === true;
  const acknowledgedWarning = req.body?.acknowledgedWarning === true;
  const reuseLocalPlan = requestWebSearch && req.body?.skipLocalAi === true;
  if (typeof req.body?.question === 'string' && req.body.question.trim().length > 1200) {
    return jsonResponse(res, 400, 'QUESTION_TOO_LONG', 'Keep the question under 1,200 characters.');
  }
  if (!question) return jsonResponse(res, 400, 'QUESTION_REQUIRED', 'Write a question before sending it.');

  let usage;
  try {
    usage = await usageStore.read(req.apiUser.uid);
  } catch {
    return jsonResponse(
      res,
      503,
      'USAGE_UNAVAILABLE',
      'Search usage is temporarily unavailable. No web search was made.',
    );
  }

  let answer = clampText(req.body?.localAnswer, 6000);
  let localAiFailed = reuseLocalPlan && req.body?.localAiFailed === true;
  let needsWebSearch = reuseLocalPlan;
  if (!reuseLocalPlan) {
    try {
      await getOllamaModel();
      const plan = await getOllamaSearchPlan({
        category: 'settling-in guide',
        question,
        location: destination || 'not provided',
        origin,
      });
      needsWebSearch = plan.needsWebSearch || needsCurrentResourceSearch('learning', question);
      answer = needsWebSearch ? getGeneralSearchGuidance('settling-in guide') : plan.answer;
    } catch (error) {
      console.error('Ollama guide search failed:', error.message);
      localAiFailed = true;
      needsWebSearch = true;
    }
  }

  if (localAiFailed && !requestWebSearch) {
    return res.json({
      answer: getGeneralSearchGuidance('settling-in guide'),
      sources: [],
      localAiFailed: true,
      needsWebSearch: true,
      searchProvider: 'general-guidance',
      usage: usageStatus(usage.webSearches),
    });
  }

  if (!requestWebSearch) {
    return res.json({
      answer,
      sources: [],
      localAiFailed: false,
      needsWebSearch,
      searchProvider: 'ollama',
      usage: usageStatus(usage.webSearches),
    });
  }

  const fallbackStatus = {
    answer,
    localAiFailed,
    needsWebSearch: true,
    searchProvider: localAiFailed ? 'brave-fallback' : 'ollama',
    usage: usageStatus(usage.webSearches),
  };
  if (!process.env.BRAVE_SEARCH_API_KEY) {
    return jsonResponse(
      res,
      503,
      'WEB_SEARCH_NOT_CONFIGURED',
      'Current web sources are not configured yet.',
      fallbackStatus,
    );
  }
  let reservation;
  try {
    reservation = await usageStore.reserve(
      req.apiUser.uid,
      freeSearchLimit,
      acknowledgedWarning,
      productionMode ? projectSearchLimit : null,
    );
  } catch {
    return jsonResponse(res, 503, 'USAGE_UNAVAILABLE', 'Search usage is temporarily unavailable. No web search was made.', fallbackStatus);
  }
  usage = reservation.usage;
  if (sendQuotaGate(res, reservation.decision, { ...fallbackStatus, usage: usageStatus(usage.webSearches) })) return;

  let sources = [];
  try {
    const searchQuery = `${question} ${origin ? `from ${origin}` : ''} ${destination ? `in ${destination}` : ''} official local government public agencies and trusted community resources`;
    sources = await searchWeb(searchQuery.slice(0, 500));
  } catch (error) {
    console.error('Brave guide fallback failed:', error.message);
    const code = error.code || 'WEB_SEARCH_FAILED';
    const status = code === 'WEB_SEARCH_NOT_CONFIGURED' ? 503
      : code === 'WEB_SEARCH_LIMIT_REACHED' ? 429
        : code === 'USAGE_SAVE_FAILED' ? 500
          : code === 'USAGE_UNAVAILABLE' ? 503 : 502;
    return jsonResponse(res, status, code, code === 'USAGE_SAVE_FAILED'
      ? error.message
      : 'The web lookup did not complete. Try again or open a source directly.', {
        ...fallbackStatus,
        usage: usageStatus(usage.webSearches),
      });
  }

  const searchProvider = localAiFailed ? 'brave-fallback' : 'ollama+brave';
  sources = prioritizeOfficialSources(sources).map((source, index) => ({ ...source, id: index + 1 }));
  if (localAiFailed) {
    answer = 'Here are current sources you can review. Verify important details with the original sources.';
  } else if (sources.length > 0) {
    try {
      answer = await createGuideAnswer(question, origin, destination, sources);
    } catch (error) {
      console.error('Ollama could not summarize Brave sources:', error.message);
      const message = error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'The summary took too long. Current sources are still available below.'
        : 'The summary could not be prepared. Open a source to review the current information.';
      return jsonResponse(res, 502, 'GUIDE_FAILED', message, {
        answer,
        sources,
        localAiFailed: false,
        searchProvider,
        usage: usageStatus(usage.webSearches),
      });
    }
  }

  res.json({
    answer,
    sources,
    localAiFailed,
    needsWebSearch: true,
    searchProvider,
    usage: usageStatus(usage.webSearches),
  });
});

app.listen(port, host, () => {
  console.log(`SettleUp API listening on ${host}:${port}`);
});
