import { getToken } from 'firebase/app-check';
import { appCheck, auth } from './firebase.js';

export async function apiFetch(input, init = {}) {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in to use SettleUp tools.');

  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${await user.getIdToken()}`);

  if (!appCheck) {
    if (import.meta.env.PROD) {
      throw new Error('Request protection is not configured. Please try again later.');
    }
  } else {
    const appCheckToken = await getToken(appCheck);
    if (!appCheckToken.token) throw new Error('This app could not verify the request. Please refresh and try again.');
    headers.set('X-Firebase-AppCheck', appCheckToken.token);
  }

  return fetch(input, { ...init, headers });
}
