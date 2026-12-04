import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const serverPath = fileURLToPath(new URL('../server/index.js', import.meta.url));

async function findAvailablePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForApi(child, url, getServerError) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`The test API exited before becoming ready.${getServerError() ? `\n${getServerError()}` : ''}`);
    }
    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error('The test API did not become ready in time.');
}

test('guide endpoint returns quota warning and limit without changing stored usage', { timeout: 15000 }, async () => {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'settleup-quota-'));
  const usageFile = join(temporaryDirectory, 'usage.json');
  const port = await findAvailablePort();
  const url = `http://127.0.0.1:${port}`;
  const month = new Date().toISOString().slice(0, 7);
  const child = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      K_SERVICE: '',
      API_AUTH_MODE: 'local',
      PORT: '',
      API_PORT: String(port),
      FREE_MONTHLY_SEARCH_LIMIT: '20',
      BRAVE_SEARCH_API_KEY: 'test-key-not-used',
      OLLAMA_BASE_URL: 'http://127.0.0.1:1',
      SETTLEUP_USAGE_FILE: usageFile,
      API_AUTH_MODE: 'local',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let serverError = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { serverError += chunk; });

  async function requestGuide() {
    return fetch(`${url}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Where can I find public library hours?',
        destination: 'Omaha, NE',
        requestWebSearch: true,
        skipLocalAi: true,
        localAiFailed: true,
        localAnswer: 'This is general guidance, not verified for your selected location.',
      }),
    });
  }

  try {
    await writeFile(usageFile, JSON.stringify({ month, webSearches: 15 }), 'utf8');
    await waitForApi(child, url, () => serverError);

    const healthResponse = await fetch(`${url}/api/health`);
    assert.deepEqual(await healthResponse.json(), { ok: true });
    assert.equal(healthResponse.headers.get('cache-control'), 'no-store');

    const locationResponse = await fetch(`${url}/api/locations/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'a' }),
    });
    assert.equal(locationResponse.status, 400);
    assert.equal(locationResponse.headers.get('cache-control'), 'no-store');

    const generalGuidanceResponse = await fetch(`${url}/api/guide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'How do I get settled?',
        destination: 'Omaha, NE',
      }),
    });
    const generalGuidance = await generalGuidanceResponse.json();
    assert.equal(generalGuidanceResponse.status, 200);
    assert.equal(generalGuidance.localAiFailed, true);
    assert.equal(generalGuidance.searchProvider, 'general-guidance');
    assert.match(generalGuidance.answer, /general guidance/i);

    const warningResponse = await requestGuide();
    const warningData = await warningResponse.json();
    assert.equal(warningResponse.status, 409);
    assert.equal(warningData.error.code, 'FREE_SEARCH_WARNING');
    assert.match(warningData.error.message, /last 5 free web searches/);
    assert.deepEqual(JSON.parse(await readFile(usageFile, 'utf8')), { month, webSearches: 15 });

    await writeFile(usageFile, JSON.stringify({ month, webSearches: 20 }), 'utf8');
    const limitResponse = await requestGuide();
    const limitData = await limitResponse.json();
    assert.equal(limitResponse.status, 429);
    assert.equal(limitData.error.code, 'FREE_SEARCH_LIMIT_REACHED');
    assert.match(limitData.error.message, /No additional search was made/);
    assert.deepEqual(JSON.parse(await readFile(usageFile, 'utf8')), { month, webSearches: 20 });
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
    }
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
