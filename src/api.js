import { getToken } from 'firebase/app-check';
import { appCheck, auth } from './firebase.js';

export async function apiFetch(input, init = {}) {
  const user = auth?.currentUser;
  if (!user) throw new Error('Sign in to use SettleUp tools.');

  const headers = new Headers(init.headers || {});
  let idToken;
  try {
    idToken = await user.getIdToken();
  } catch {
    throw new Error('Could not verify your sign-in. Refresh the page and try again.');
  }
  headers.set('Authorization', `Bearer ${idToken}`);

  if (!appCheck) {
    if (import.meta.env.PROD) {
      throw new Error('Request protection is not configured. Please try again later.');
    }
  } else {
    let appCheckToken;
    try {
      appCheckToken = await getToken(appCheck);
    } catch {
      throw new Error('This app could not verify the request. Check your connection and try again.');
    }
    if (!appCheckToken.token) throw new Error('This app could not verify the request. Please refresh and try again.');
    headers.set('X-Firebase-AppCheck', appCheckToken.token);
  }

  try {
    return await fetch(input, { ...init, headers });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not reach SettleUp. Check your connection and try again.');
  }
}
