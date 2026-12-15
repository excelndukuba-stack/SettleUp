import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Compass,
  House,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { auth } from './firebase.js';
import { getSignUpValidationError } from './authValidation.js';
import InstallAppButton from './InstallAppButton.jsx';
import { capitalizeName } from './nameFormatting.js';
import './public.css';

const features = [
  {
    icon: MapPin,
    title: 'Plan the first 90 days',
    detail: 'Turn a move into manageable phases with a flexible timeline and personal checklist.',
  },
  {
    icon: House,
    title: 'Understand your costs',
    detail: 'Organize monthly and one-time expenses in a budget built from your own estimates.',
  },
  {
    icon: Sparkles,
    title: 'Keep useful sources together',
    detail: 'Save HTTPS links with your own labels and review dates; SettleUp does not verify them for you.',
  },
];

function PublicLayout({ children, user }) {
  return (
    <div className="public-site">
      <header className="public-header">
        <div className="public-header-inner">
          <Link className="public-brand" to="/" aria-label="SettleUp home">
            <span className="public-brand-mark"><Compass size={19} /></span>
            <span>Settle<span>Up</span></span>
          </Link>
          <nav className="public-nav" aria-label="Public navigation">
            <Link to="/">Home</Link>
            <Link to="/about">About</Link>
            <InstallAppButton className="install-app-control--public" />
            {user
              ? <Link className="public-nav-cta" to="/app">Open the app <ArrowRight size={15} /></Link>
              : auth
                ? <>
                    <Link to="/login">Log in</Link>
                    <Link className="public-nav-cta" to="/signup">Sign up <ArrowRight size={15} /></Link>
                  </>
                : <Link className="public-nav-cta" to="/about">Explore preview <ArrowRight size={15} /></Link>}
          </nav>
        </div>
      </header>
      {children}
      <footer className="public-footer">
        <Link className="public-brand" to="/">
          <span className="public-brand-mark"><Compass size={17} /></span>
          <span>Settle<span>Up</span></span>
        </Link>
        <span>Practical planning for a new place.</span>
        <Link to="/about">About SettleUp <ArrowUpRight size={14} /></Link>
      </footer>
    </div>
  );
}

export function LandingPage({ user }) {
  return (
    <PublicLayout user={user}>
      <main className="public-main">
        <section className="public-hero">
          <div className="public-hero-copy">
            <span className="public-eyebrow"><span /> A FRESH START, MADE CLEARER</span>
            <h1>Your next chapter starts with a plan.</h1>
            <p>SettleUp brings practical moving and settling-in tools together, so you can explore a new place and work out your next steps at your own pace.</p>
            <div className="public-hero-actions">
              <Link className="public-button public-button-primary" to={user ? '/app' : auth ? '/signup' : '/about'}>
                {user ? 'Open SettleUp' : auth ? 'Create your account' : 'Explore the preview'} <ArrowRight size={17} />
              </Link>
              <Link className="public-button public-button-secondary" to="/about">Get to know us</Link>
            </div>
            <span className="public-hero-note"><ShieldCheck size={15} />
              {auth
                ? 'Your plan is saved in this browser, not synced to a cloud account.'
                : 'This public preview is for exploring; account sign-in is not connected here yet.'}
            </span>
          </div>
          <div className="public-hero-art" aria-hidden="true">
            <div className="public-art-sun" />
            <div className="public-art-orbit public-art-orbit-one" />
            <div className="public-art-orbit public-art-orbit-two" />
            <div className="public-art-hill public-art-hill-back" />
            <div className="public-art-hill public-art-hill-front" />
            <div className="public-art-home"><House size={74} strokeWidth={1.1} /></div>
            <div className="public-art-pin"><MapPin size={20} /></div>
          </div>
        </section>

        <section className="public-feature-section" aria-labelledby="public-features-title">
          <div className="public-section-heading">
            <span className="public-eyebrow"><span /> A LITTLE MORE GROUNDED</span>
            <h2 id="public-features-title">A useful place to begin.</h2>
            <p>Move planning can feel like a lot. Break it into smaller questions and manageable steps.</p>
          </div>
          <div className="public-feature-grid">
            {features.map(({ icon: Icon, title, detail }, index) => (
              <article className="public-feature-card" key={title}>
                <span className={`public-feature-icon public-feature-icon-${index}`}><Icon size={20} /></span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="public-about-callout">
          <div className="public-callout-icon"><BookOpen size={22} /></div>
          <div>
            <span className="public-eyebrow"><span /> BUILT FOR REAL-LIFE QUESTIONS</span>
            <h2>Helpful tools, with the limits made clear.</h2>
            <p>SettleUp is a planning aid—not a verified directory or professional service. We explain when information comes from outside sources and encourage you to confirm important details.</p>
          </div>
          <Link className="public-text-link" to="/about">About our approach <ArrowRight size={16} /></Link>
        </section>
      </main>
    </PublicLayout>
  );
}

export function AboutPage({ user }) {
  return (
    <PublicLayout user={user}>
      <main className="public-main public-about-page">
        <section className="public-about-hero">
          <span className="public-eyebrow"><span /> ABOUT SETTLEUP</span>
          <h1>Moving somewhere new is a big step. Planning it can start small.</h1>
          <p>SettleUp is a practical starting point for exploring a place, organizing questions, and finding the next useful step—whether you are planning a move or have already arrived.</p>
        </section>

        <section className="public-about-grid">
          <article className="public-about-card">
            <span className="public-feature-icon public-feature-icon-0"><Compass size={20} /></span>
            <h2>What SettleUp helps with</h2>
            <p>Explore housing and work resources, compare everyday costs, find local essentials, and learn about a destination from one place.</p>
          </article>
          <article className="public-about-card">
            <span className="public-feature-icon public-feature-icon-2"><Sparkles size={20} /></span>
            <h2>The SettleUp guide</h2>
            <p>Hosted AI is not enabled. The guide offers general planning help; if you choose to find current sources, the selected topic and location may be sent to a search provider. Search requires a configured backend and is subject to limits.</p>
          </article>
          <article className="public-about-card">
            <span className="public-feature-icon public-feature-icon-1"><LockKeyhole size={20} /></span>
            <h2>Privacy and outside services</h2>
            <p>Your planner dates, checklist, budget, and saved links stay in this browser and are not synced to a cloud account. Place search, currency, maps, and any requested web search may contact their respective providers.</p>
          </article>
          <article className="public-about-card">
            <span className="public-feature-icon public-feature-icon-0"><ShieldCheck size={20} /></span>
            <h2>Know what it is—and isn’t</h2>
            <p>Search results and links you save are not independently verified. Confirm legal, financial, housing, and public-service details with the relevant official source.</p>
          </article>
        </section>

        <section className="public-about-note">
          <div>
            <span className="public-eyebrow"><span /> STILL GROWING</span>
            <h2>Start with what matters to you.</h2>
            <p>SettleUp is a prototype. Its tools are meant to help you organize research—not make decisions for you or replace trusted local advice.</p>
          </div>
          <Link className="public-button public-button-primary" to={user ? '/app' : auth ? '/signup' : '/'}>
            {user ? 'Open the app' : auth ? 'Get started' : 'Explore the preview'} <ArrowRight size={17} />
          </Link>
        </section>
      </main>
    </PublicLayout>
  );
}

function authErrorMessage(error) {
  const messages = {
    'auth/email-already-in-use': 'An account already uses that email. Try logging in instead.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/invalid-credential': 'That email and password combination was not recognized.',
    'auth/user-disabled': 'This account is disabled. Contact support for help.',
    'auth/operation-not-allowed': 'This sign-in method is disabled. Enable it in Firebase Authentication settings.',
    'auth/too-many-requests': 'There have been too many attempts. Wait a little and try again.',
    'auth/weak-password': 'Choose a stronger password with at least 8 characters.',
    'auth/network-request-failed': 'Could not reach the sign-in service. Check your connection and try again.',
    'auth/unauthorized-domain': 'This website is not authorized in Firebase Authentication settings.',
    'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.',
    'auth/popup-closed-by-user': 'The Google sign-in window was closed before sign-in finished.',
    'auth/account-exists-with-different-credential': 'An account already uses this email with another sign-in method. Log in using that method.',
  };
  return messages[error.code] || 'We could not complete that request. Check your details and try again.';
}

export function AuthPage({ mode, user, authError }) {
  const isSignup = mode === 'signup';
  const navigate = useNavigate();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (user) navigate('/app', { replace: true });
  }, [user, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (!auth) {
      setError('Firebase sign-in is not configured yet. Add the Firebase web app settings to .env.local, enable Email/Password and Google sign-in, then restart SettleUp.');
      return;
    }
    const formattedName = capitalizeName(name);
    const validationError = isSignup
      ? getSignUpValidationError({ name: formattedName, password, confirmPassword })
      : password.length < 8
        ? 'Use a password with at least 8 characters.'
        : '';
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    try {
      if (isSignup) {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(credential.user, { displayName: formattedName });
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      const destination = location.state?.from || '/app';
      navigate(destination, { replace: true });
    } catch (requestError) {
      setError(authErrorMessage(requestError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handlePasswordReset() {
    setError('');
    setNotice('');
    if (!auth) {
      setError('Firebase sign-in is not configured yet.');
      return;
    }
    if (!email.trim()) {
      setError('Enter your email address first, then choose password reset.');
      return;
    }
    setIsSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice('If an account exists for that address, Firebase will send password reset instructions.');
    } catch (requestError) {
      setError(authErrorMessage(requestError));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setNotice('');
    if (!auth) {
      setError('Firebase sign-in is not configured yet.');
      return;
    }
    setIsSubmitting(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      const destination = location.state?.from || '/app';
      navigate(destination, { replace: true });
    } catch (requestError) {
      setError(authErrorMessage(requestError));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <PublicLayout user={user}>
      <main className="public-auth-wrap">
        <section className="public-auth-card" aria-labelledby="auth-heading">
          <div className="public-auth-icon"><LockKeyhole size={22} /></div>
          <span className="public-eyebrow"><span /> YOUR SETTLEUP ACCOUNT</span>
          <h1 id="auth-heading">{isSignup ? 'Create your account.' : 'Welcome back.'}</h1>
          <p className="public-auth-intro">{isSignup ? 'Save your place and start planning one step at a time.' : 'Log in to continue to your SettleUp workspace.'}</p>

          {(authError || !auth) && (
            <div className="public-config-notice" role="status">
              {authError || 'Firebase sign-in is not connected yet. Add the Firebase web app settings to .env.local and enable Email/Password and Google in Firebase Console.'}
            </div>
          )}
          {error && <div className="public-form-error" role="alert">{error}</div>}
          {notice && <div className="public-form-notice" role="status">{notice}</div>}

          <form className="public-auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <label>
                <span>Your name</span>
                <input autoComplete="name" autoCapitalize="words" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
              </label>
            )}
            <label>
              <span>Email address</span>
              <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </label>
            <label>
              <span>Password</span>
              <input type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required />
            </label>
            {isSignup && (
              <label>
                <span>Confirm password</span>
                <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required />
              </label>
            )}
            <button className="public-button public-button-primary public-auth-submit" type="submit" disabled={!auth || isSubmitting}>
              {isSubmitting ? <><LoaderCircle className="public-spinner" size={17} /> Working…</> : isSignup ? 'Create account' : 'Log in'}
              {!isSubmitting && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="public-auth-divider"><span>or</span></div>
          <button className="public-button public-google-button" type="button" onClick={handleGoogleSignIn} disabled={!auth || isSubmitting}>
            <span className="public-google-mark" aria-hidden="true">G</span>
            Continue with Google
          </button>

          {!isSignup && <button className="public-reset-button" type="button" onClick={handlePasswordReset} disabled={!auth || isSubmitting}>Forgot your password?</button>}
          <p className="public-auth-switch">
            {isSignup ? 'Already have an account?' : 'New to SettleUp?'}
            {' '}
            <Link to={isSignup ? '/login' : '/signup'}>{isSignup ? 'Log in' : 'Create an account'}</Link>
          </p>
          <p className="public-auth-footnote">Your password is handled by Firebase Authentication. SettleUp does not store it.</p>
        </section>
      </main>
    </PublicLayout>
  );
}
