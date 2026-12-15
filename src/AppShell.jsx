import { Component, lazy, Suspense, useEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AboutPage, AuthPage, LandingPage } from './PublicPages.jsx';
import { auth } from './firebase.js';

const DashboardApp = lazy(() => import('./App.jsx'));

class DashboardErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('SettleUp could not load the dashboard.', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="public-error-wrap">
          <section className="public-error-card" role="alert">
            <h1>We couldn’t open your SettleUp workspace.</h1>
            <p>Your saved plans remain in this browser. Reload the page and try again.</p>
            <button type="button" className="public-button public-button-primary" onClick={() => window.location.reload()}>
              Reload SettleUp
            </button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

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
            ? <Suspense fallback={<LoadingPage />}>
                <DashboardErrorBoundary>
                  <DashboardApp user={user} onSignOut={handleSignOut} />
                </DashboardErrorBoundary>
              </Suspense>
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
