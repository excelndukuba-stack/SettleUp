import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createApiSecurityMiddleware } from '../server/apiSecurity.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const serverPath = fileURLToPath(new URL('../server/index.js', import.meta.url));

function createRequest({ method = 'POST', path = '/usage', headers = {} } = {}) {
  return {
    method,
    path,
    get(name) {
      return headers[name.toLowerCase()] || '';
    },
  };
}

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

async function invoke(middleware, requestOptions) {
  const req = createRequest(requestOptions);
  const res = createResponse();
  let continued = false;
  await middleware(req, res, () => { continued = true; });
  return { req, res, continued };
}

test('requires a Firebase ID token and App Check token for protected production routes', async () => {
  let verifierCalls = 0;
  const middleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async () => { verifierCalls += 1; return { uid: 'user-1' }; },
    verifyAppCheckToken: async () => { verifierCalls += 1; },
  });

  const missingAuth = await invoke(middleware);
  assert.equal(missingAuth.res.statusCode, 401);
  assert.equal(missingAuth.res.body.error.code, 'AUTHENTICATION_REQUIRED');

  const missingAppCheck = await invoke(middleware, {
    headers: { authorization: 'Bearer valid-id-token' },
  });
  assert.equal(missingAppCheck.res.statusCode, 403);
  assert.equal(missingAppCheck.res.body.error.code, 'APP_CHECK_REQUIRED');
  assert.equal(verifierCalls, 0);
});

test('verifies tokens and attaches only the verified Firebase UID', async () => {
  const middleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async (token) => {
      assert.equal(token, 'valid-id-token');
      return { uid: 'firebase-user-123', email: 'not-attached@example.test' };
    },
    verifyAppCheckToken: async (token) => assert.equal(token, 'valid-app-check-token'),
  });

  const result = await invoke(middleware, {
    headers: {
      authorization: 'Bearer valid-id-token',
      'x-firebase-appcheck': 'valid-app-check-token',
    },
  });

  assert.equal(result.continued, true);
  assert.deepEqual(result.req.apiUser, { uid: 'firebase-user-123' });
});

test('rejects invalid Firebase tokens and fails closed if verification is unavailable', async () => {
  const invalidTokenMiddleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async () => { throw Object.assign(new Error('invalid'), { code: 'auth/invalid-id-token' }); },
    verifyAppCheckToken: async () => {},
  });
  const invalidToken = await invoke(invalidTokenMiddleware, {
    headers: {
      authorization: 'Bearer invalid-token',
      'x-firebase-appcheck': 'valid-app-check-token',
    },
  });
  assert.equal(invalidToken.res.statusCode, 401);

  const unavailableMiddleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async () => { throw new Error('network unavailable'); },
    verifyAppCheckToken: async () => {},
  });
  const unavailable = await invoke(unavailableMiddleware, {
    headers: {
      authorization: 'Bearer valid-id-token',
      'x-firebase-appcheck': 'valid-app-check-token',
    },
  });
  assert.equal(unavailable.res.statusCode, 503);
  assert.equal(unavailable.res.body.error.code, 'AUTHENTICATION_UNAVAILABLE');
});

test('rejects App Check tokens that fail verification', async () => {
  const middleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async () => ({ uid: 'user-1' }),
    verifyAppCheckToken: async () => {
      throw Object.assign(new Error('invalid app check'), { code: 'app-check/invalid-token' });
    },
  });
  const result = await invoke(middleware, {
    headers: {
      authorization: 'Bearer valid-id-token',
      'x-firebase-appcheck': 'invalid-app-check-token',
    },
  });

  assert.equal(result.res.statusCode, 403);
  assert.equal(result.res.body.error.code, 'APP_CHECK_FAILED');
});

test('keeps the minimal health endpoint public for platform health checks', async () => {
  const middleware = createApiSecurityMiddleware({
    enabled: true,
    verifyIdToken: async () => { throw new Error('must not be called'); },
    verifyAppCheckToken: async () => { throw new Error('must not be called'); },
  });

  const result = await invoke(middleware, { method: 'GET', path: '/health' });
  assert.equal(result.continued, true);
});

test('production startup cannot be downgraded to local auth mode', { timeout: 10000 }, async () => {
  const child = spawn(process.execPath, [serverPath], {
    cwd: projectRoot,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      K_SERVICE: '',
      API_AUTH_MODE: 'local',
      FIREBASE_PROJECT_ID: '',
      FIREBASE_APP_ID: '',
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });

  assert.notEqual(exitCode, 0);
  assert.match(stderr, /FIREBASE_PROJECT_ID must be configured for production API authentication/);
  assert.doesNotMatch(stderr, /SettleUp API listening/);
});
