import dotenv from 'dotenv';
import express from 'express';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: '.env.local' });

const app = express();
const port = Number(process.env.API_PORT || 3001);
const photonBaseUrl = process.env.PHOTON_BASE_URL || 'https://photon.komoot.io';
const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
const ollamaModel = process.env.OLLAMA_MODEL || 'qwen3:4b';
const parsedSearchLimit = Number.parseInt(process.env.FREE_MONTHLY_SEARCH_LIMIT || '20', 10);
const freeSearchLimit = Number.isFinite(parsedSearchLimit) ? Math.max(0, parsedSearchLimit) : 0;
const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const usageFile = join(projectRoot, '.settleup-data', 'usage.json');
const photonCache = new Map();
const currencyRateCache = new Map();
let photonQueue = Promise.resolve();
let lastPhotonRequestAt = 0;

app.use(express.json({ limit: '16kb' }));

function jsonResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

function clampText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function monthKey() {
  return new Date().toISOString().slice(0, 7);
}

async function readUsage() {
  let data;
  try {
    data = JSON.parse(await readFile(usageFile, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { month: monthKey(), webSearches: 0 };
    throw error;
  }
  if (!data || typeof data !== 'object') throw new Error('The local usage counter is invalid.');
  if (data.month !== monthKey()) return { month: monthKey(), webSearches: 0 };
  if (!Number.isInteger(data.webSearches) || data.webSearches < 0) {
    throw new Error('The local usage counter is invalid.');
  }
  return data;
}

async function writeUsage(usage) {
  await mkdir(dirname(usageFile), { recursive: true });
  await writeFile(usageFile, JSON.stringify(usage, null, 2), 'utf8');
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
    localModel: ollamaModel,
    premiumAvailable: false,
  };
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

app.get('/api/health', async (_req, res) => {
  try {
    const usage = await readUsage();
    res.json({
      ok: true,
      usage: usageStatus(usage.webSearches),
      localAiConfigured: Boolean(process.env.OLLAMA_BASE_URL || process.env.OLLAMA_MODEL),
    });
  } catch {
    jsonResponse(res, 500, 'USAGE_UNAVAILABLE', 'Could not read the local usage counter.');
  }
});

app.get('/api/usage', async (_req, res) => {
  try {
    const usage = await readUsage();
    res.json(usageStatus(usage.webSearches));
  } catch {
    jsonResponse(res, 500, 'USAGE_UNAVAILABLE', 'Could not read the local usage counter.');
  }
});

app.get('/api/locations/search', async (req, res) => {
  const query = clampText(req.query.q, 120);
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

app.get('/api/locations/reverse', async (req, res) => {
  const latitude = Number(req.query.lat);
  const longitude = Number(req.query.lon);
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
      };
    })
    .filter(Boolean)
    .slice(0, 6)
    .map((result, index) => ({ ...result, id: index + 1 }));
}

function isGovernmentDomain(hostname) {
  const knownDomains = [
    'canada.ca',
    'europa.eu',
    'bund.de',
    'service-public.fr',
  ];
  if (knownDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))) return true;

  const labels = hostname.split('.');
  const governmentLabels = new Set(['gov', 'govt', 'gouv', 'gob', 'gc']);
  return labels.some((label, index) => (
    governmentLabels.has(label) && (index === labels.length - 1 || index === labels.length - 2)
  ));
}

function buildResourceSearchQueries(category, topic, location) {
  const primary = {
    housing: `${topic} reputable rental listings property websites in ${location}`,
    jobs: `${topic} job openings established job boards official employer careers in ${location}`,
    'employment-support': `${topic} official employment support established nonprofit in ${location}`,
    learning: `${topic} in ${location} official government and trusted community resources`,
    community: `${topic} in ${location} local service locations, public facilities, and trusted community organizations`,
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

async function handleResourceSearch(req, res, categoryOverride) {
  const topic = clampText(req.body?.topic, 180);
  const location = clampText(req.body?.location, 120);
  const category = categoryOverride || clampText(req.body?.category, 32);
  const acknowledgedWarning = req.body?.acknowledgedWarning === true;
  const categories = new Set(['housing', 'jobs', 'employment-support', 'learning', 'community']);
  if (!topic) return jsonResponse(res, 400, 'RESOURCE_SEARCH_TOPIC_REQUIRED', 'Enter a topic to search.');
  if (!location) return jsonResponse(res, 400, 'RESOURCE_SEARCH_LOCATION_REQUIRED', 'Choose a location before searching.');
  if (!categories.has(category)) return jsonResponse(res, 400, 'RESOURCE_SEARCH_CATEGORY_INVALID', 'Choose a supported search category.');

  let usage;
  try {
    usage = await readUsage();
  } catch {
    return jsonResponse(res, 500, 'USAGE_UNAVAILABLE', 'Could not read the local search usage counter.');
  }

  if (!process.env.BRAVE_SEARCH_API_KEY) {
    return jsonResponse(res, 503, 'RESOURCE_SEARCH_NOT_CONFIGURED', 'In-app search needs a Brave Search API key in .env.local. No search was made.');
  }
  if (freeSearchLimit === 0) {
    return jsonResponse(res, 403, 'WEB_SEARCH_DISABLED', 'In-app web search is disabled until a free monthly search limit is configured.');
  }
  if (usage.webSearches >= freeSearchLimit) {
    return jsonResponse(res, 429, 'FREE_SEARCH_LIMIT_REACHED', 'The free monthly web-search limit has been reached. No paid search was made.');
  }

  const warningThreshold = Math.max(1, Math.ceil(freeSearchLimit * 0.8));
  if (usage.webSearches + 1 >= warningThreshold && !acknowledgedWarning) {
    return res.status(409).json({
      error: {
        code: 'FREE_SEARCH_WARNING',
        message: `This in-app search will use one of your last ${freeSearchLimit - usage.webSearches} free searches this month. A government-focused follow-up may run if no direct results are found. No paid fallback is enabled.`,
      },
      usage: usageStatus(usage.webSearches),
    });
  }

  try {
    const queries = buildResourceSearchQueries(category, topic, location);
    let sources = await searchWeb(queries.primary);
    let fallbackUsed = false;
    if (sources.length === 0) {
      const governmentSources = await searchWeb(queries.governmentFallback);
      sources = governmentSources.filter((source) => source.isGovernmentSource);
      fallbackUsed = true;
    }
    sources.sort((left, right) => Number(right.isGovernmentSource) - Number(left.isGovernmentSource));
    sources = sources.map((source, index) => ({ ...source, id: index + 1 }));
    usage.webSearches += 1;
    await writeUsage(usage);
    res.json({
      topic,
      location,
      category,
      sources,
      fallbackUsed,
      fallbackLabel: fallbackUsed ? queries.fallbackLabel : '',
      usage: usageStatus(usage.webSearches),
    });
  } catch (error) {
    console.error('In-app resource search failed:', error.message);
    const code = error.code || 'WEB_SEARCH_FAILED';
    const status = code === 'WEB_SEARCH_NOT_CONFIGURED' ? 503 : code === 'WEB_SEARCH_LIMIT_REACHED' ? 429 : 502;
    jsonResponse(res, status, code, code === 'WEB_SEARCH_NOT_CONFIGURED'
      ? 'Add a free-tier Brave Search API key to .env.local to enable in-app searches. No search or charge was made.'
      : 'The in-app search did not complete. No paid fallback is enabled.');
  }
}

app.post('/api/resources/search', (req, res) => handleResourceSearch(req, res));
app.post('/api/knowledge/search', (req, res) => handleResourceSearch(req, res, 'learning'));

app.post('/api/guide', async (req, res) => {
  const question = clampText(req.body?.question, 1200);
  const origin = clampText(req.body?.origin, 120);
  const destination = clampText(req.body?.destination, 120);
  const includeWeb = req.body?.includeWeb === true;
  const acknowledgedWarning = req.body?.acknowledgedWarning === true;
  if (!question) return jsonResponse(res, 400, 'QUESTION_REQUIRED', 'Write a question before sending it.');
  if (question.length > 1200) return jsonResponse(res, 400, 'QUESTION_TOO_LONG', 'Keep the question under 1,200 characters.');

  let usage;
  try {
    usage = await readUsage();
    await getOllamaModel();
  } catch (error) {
    return jsonResponse(
      res,
      503,
      'LOCAL_AI_UNAVAILABLE',
      error.message,
    );
  }

  let sources = [];
  if (includeWeb) {
    if (freeSearchLimit === 0) {
      return jsonResponse(res, 403, 'WEB_SEARCH_DISABLED', 'Web search is disabled until a free monthly search limit is configured.');
    }
    if (usage.webSearches >= freeSearchLimit) {
      return jsonResponse(res, 429, 'FREE_SEARCH_LIMIT_REACHED', 'The free monthly web-search limit has been reached. No paid search was made.');
    }
    const warningThreshold = Math.max(1, Math.ceil(freeSearchLimit * 0.8));
    if (usage.webSearches + 1 >= warningThreshold && !acknowledgedWarning) {
      return res.status(409).json({
        error: {
          code: 'FREE_SEARCH_WARNING',
          message: `This search will use one of your last ${freeSearchLimit - usage.webSearches} free searches this month. No paid fallback is enabled.`,
        },
        usage: usageStatus(usage.webSearches),
      });
    }

    try {
      const searchQuery = `${question} ${origin ? `from ${origin}` : ''} ${destination ? `in ${destination}` : ''} official government and trusted community resources`;
      sources = await searchWeb(searchQuery.slice(0, 500));
    } catch (error) {
      console.error('Web resource search failed:', error.message);
      const code = error.code || 'WEB_SEARCH_FAILED';
      const status = code === 'WEB_SEARCH_NOT_CONFIGURED' ? 503 : code === 'WEB_SEARCH_LIMIT_REACHED' ? 429 : 502;
      return jsonResponse(res, status, code, code === 'WEB_SEARCH_NOT_CONFIGURED'
        ? 'Add a free Brave Search API key to .env.local to enable web resources. No search or charge was made.'
        : 'Web search did not complete. No paid fallback is enabled.');
    }
  }

  const context = sources.length
    ? `\n\nCurrent web sources (cite only these with [number]):\n${sources.map((source) => `[${source.id}] ${source.title}\n${source.description}\n${source.url}`).join('\n\n')}`
    : '';
  const userPrompt = [
    `Current or starting location: ${origin || 'not provided'}.`,
    `Location being explored: ${destination || 'not provided'}.`,
    `Question: ${question}`,
    context,
  ].join('\n');

  try {
    const response = await fetch(new URL('/api/chat', ollamaBaseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: ollamaModel,
        stream: false,
        options: { temperature: 0.2 },
        messages: [
          {
            role: 'system',
            content: 'You are SettleUp, a practical guide for people settling in a new place. Give concise, actionable checklists. For immigration, legal, employment, housing, or benefits questions, distinguish general information from advice and tell the user to confirm current rules with the relevant official authority. Never invent requirements, links, or citations. If web sources are provided, cite claims with their [number] and prioritize official government, consular, public-service, and established nonprofit sources. If no sources are provided, say you cannot verify current requirements and do not present guesses as current facts. Do not ask for passport numbers, account credentials, or other sensitive personal details.',
          },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) throw new Error(`Local AI returned ${response.status}.`);
    const data = await response.json();
    const answer = clampText(data.message?.content, 6000);
    if (!answer) throw new Error('The local AI returned an empty answer.');

    if (includeWeb) {
      usage.webSearches += 1;
      await writeUsage(usage);
    }
    res.json({ answer, sources, usage: usageStatus(usage.webSearches) });
  } catch (error) {
    console.error('Local guide request failed:', error.message);
    jsonResponse(res, 502, 'GUIDE_FAILED', 'The local guide could not complete this answer. Your conversation was not saved.');
  }
});

app.listen(port, '127.0.0.1', () => {
  console.log(`SettleUp local API listening at http://127.0.0.1:${port}`);
});
