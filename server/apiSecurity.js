const invalidIdTokenCodes = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/user-disabled',
  'auth/user-not-found',
]);

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

export function createApiSecurityMiddleware({
  enabled,
  verifyIdToken,
  verifyAppCheckToken,
}) {
  return async function apiSecurityMiddleware(req, res, next) {
    if (req.method === 'GET' && req.path === '/health') return next();

    if (!enabled) {
      req.apiUser = { uid: 'local-development' };
      return next();
    }

    const authorization = req.get('authorization') || '';
    const match = /^Bearer ([^\s]+)$/i.exec(authorization);
    if (!match) {
      return errorResponse(res, 401, 'AUTHENTICATION_REQUIRED', 'Sign in before using SettleUp tools.');
    }

    const appCheckToken = req.get('x-firebase-appcheck');
    if (!appCheckToken) {
      return errorResponse(res, 403, 'APP_CHECK_REQUIRED', 'This app could not verify the request. Refresh and try again.');
    }

    try {
      const decodedToken = await verifyIdToken(match[1]);
      if (!decodedToken?.uid) {
        return errorResponse(res, 401, 'AUTHENTICATION_REQUIRED', 'Your sign-in could not be verified. Sign in again.');
      }
      req.apiUser = { uid: decodedToken.uid };
    } catch (error) {
      if (invalidIdTokenCodes.has(error?.code)) {
        return errorResponse(res, 401, 'AUTHENTICATION_REQUIRED', 'Your sign-in could not be verified. Sign in again.');
      }
      console.error('Firebase sign-in verification is unavailable.');
      return errorResponse(res, 503, 'AUTHENTICATION_UNAVAILABLE', 'Sign-in verification is temporarily unavailable.');
    }

    try {
      await verifyAppCheckToken(appCheckToken);
    } catch (error) {
      if (typeof error?.code === 'string' && error.code.startsWith('app-check/')) {
        return errorResponse(res, 403, 'APP_CHECK_FAILED', 'This app could not verify the request. Refresh and try again.');
      }
      console.error('Firebase App Check verification is unavailable.');
      return errorResponse(res, 503, 'APP_CHECK_UNAVAILABLE', 'Request verification is temporarily unavailable.');
    }

    return next();
  };
}
