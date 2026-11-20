import { useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import DashboardApp from './App.jsx';
import { AboutPage, AuthPage, LandingPage } from './PublicPages.jsx';
import { auth } from './firebase.js';

function LoadingPage() {
  return <main className="public-loading" role="status">Loading your SettleUp account…</main>;
}

function AppRoutes() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(auth));
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!auth) return undefined;
    return onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthError('');
        setAuthLoading(false);
      },
      () => {
        setAuthError('We could not check your sign-in status. Please refresh and try again.');
        setAuthLoading(false);
      },
    );
  }, []);

  async function handleSignOut() {
    if (!auth) throw new Error('Sign-in is not configured.');
    try {
      await signOut(auth);
    } catch {
      throw new Error('Could not sign out. Please try again.');
    }
  }

  return (
    <Routes>
      <Route path="/" element={<LandingPage user={user} />} />
      <Route path="/about" element={<AboutPage user={user} />} />
      <Route path="/signup" element={<AuthPage mode="signup" user={user} authError={authError} />} />
      <Route path="/login" element={<AuthPage mode="login" user={user} authError={authError} />} />
      <Route
        path="/app"
        element={authLoading
          ? <LoadingPage />
          : user
            ? <DashboardApp user={user} onSignOut={handleSignOut} />
            : <Navigate to="/login" replace state={{ from: '/app' }} />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function AppShell() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}
