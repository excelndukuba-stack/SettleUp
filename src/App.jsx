import { useEffect, useMemo, useRef, useState } from 'react';
import countryToCurrency from 'country-to-currency';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CircleHelp,
  Compass,
  Crosshair,
  Database,
  ExternalLink,
  GraduationCap,
  HeartHandshake,
  Home,
  House,
  LockKeyhole,
  LogOut,
  Map,
  MapPin,
  Menu,
  MessageCircle,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { updateProfile } from 'firebase/auth';
import { capitalizeName } from './nameFormatting.js';
import { apiFetch } from './api.js';
import InstallAppButton from './InstallAppButton.jsx';
import MovePlanner from './MovePlanner.jsx';
import { DEFAULT_INTERFACE_PREFERENCES, readInterfacePreferences } from './interfacePreferences.js';
import { SUPPORTED_LOCALES, translate } from './locale.js';
import { shouldRecenterMap } from './mapViewport.js';
import {
  createChecklistStorageKey,
  readChecklistProgress,
  toggleChecklistStep,
} from './checklistStorage.js';
import { createMovePlannerStorageKey } from './movePlanner.js';
const ACTIVITY_STORAGE_KEY = 'settleup.saved-activity';
const THEME_STORAGE_KEY = 'settleup.theme';
const TOUR_STORAGE_KEY = 'settleup.tour.completed';
const INTERFACE_PREFERENCES_KEY = 'settleup.interface-preferences';
const googleMapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
let googleMapsLoadPromise;

function loadGoogleMaps(apiKey) {
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (googleMapsLoadPromise) return googleMapsLoadPromise;

  const callbackName = `__settleUpGoogleMaps_${Math.random().toString(36).slice(2)}`;
  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    window[callbackName] = () => {
      const maps = window.google?.maps;
      delete window[callbackName];
      if (maps?.Map) resolve(maps);
      else reject(new Error('Google Maps loaded without its map library.'));
    };
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=${callbackName}&loading=async&v=weekly`;
    script.onerror = () => {
      delete window[callbackName];
      reject(new Error('Google Maps could not be loaded. Check the API key and network connection.'));
    };
    document.head.appendChild(script);
  }).catch((error) => {
    googleMapsLoadPromise = undefined;
    throw error;
  });

  return googleMapsLoadPromise;
}

function readSavedActivity(storageKey) {
  try {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return { messages: [], error: '' };
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error('Saved activity has an invalid format.');
    const messages = parsed.filter((message) =>
      message
      && typeof message.question === 'string'
      && typeof message.answer === 'string',
    );
    return { messages, error: '' };
  } catch {
    return { messages: [], error: 'Saved activity could not be read from this browser.' };
  }
}

function formatCurrency(value, currency) {
  const amount = Number(value) || 0;
  if (!currency) return amount.toLocaleString();
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function currencySymbol(currency) {
  if (!currency) return '';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).formatToParts(0).find((part) => part.type === 'currency')?.value || currency;
  } catch {
    return currency;
  }
}

function currencyForPlace(place) {
  const countryCode = String(place?.countryCode || '').toUpperCase();
  return place?.currency || countryToCurrency[countryCode] || '';
}

function SourcePageDate({ pageDate }) {
  return (
    <small className="knowledge-source-date">
      {pageDate ? `Brave page date: ${pageDate}` : 'Brave did not supply a page date.'}
    </small>
  );
}

function StarterPlan({
  moveStatus,
  startingPlace,
  destinationPlace,
  steps,
  completedSteps,
  completedStepCount,
  progress,
  onToggleStep,
  onNavigate,
  onBudget,
  storageMessage,
}) {
  return (
    <div className="starter-plan" aria-live="polite">
      <div className="starter-plan-heading">
        <div>
          <span className="section-kicker">{moveStatus === 'moved' ? 'YOUR SETTLING-IN CHECKLIST' : 'YOUR PRE-MOVE CHECKLIST'}</span>
          <h3>{startingPlace.label} <ArrowRight size={15} /> {destinationPlace.label}</h3>
        </div>
        <span className="progress-pill"><span /> {moveStatus === 'moved' ? 'Settling in' : 'Planning ahead'}</span>
      </div>
      <div className="starter-plan-progress">
        <span>{completedStepCount} of {steps.length} tasks complete</span>
        <div
          role="progressbar"
          aria-label="Checklist progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={completedStepCount}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="starter-plan-grid">
        {steps.map((step, index) => {
          const isComplete = completedSteps.includes(step.id);
          return (
            <article className={isComplete ? 'starter-step-complete' : ''} key={step.id}>
              <label className="starter-step-toggle">
                <input
                  type="checkbox"
                  checked={isComplete}
                  aria-label={`${isComplete ? 'Uncheck' : 'Complete'} task: ${step.title}`}
                  onChange={() => onToggleStep(step.id)}
                />
                <span className="starter-step-number">0{index + 1}</span>
                <span className="starter-step-copy">
                  <strong>{step.title}</strong>
                  <small>{step.detail}</small>
                </span>
              </label>
              <button
                className="text-link"
                onClick={() => step.action === 'budget' ? onBudget() : onNavigate(step.action)}
              >
                {step.actionLabel} <ArrowRight size={14} />
              </button>
            </article>
          );
        })}
      </div>
      {storageMessage && <p className="starter-checklist-error" role="alert">{storageMessage}</p>}
      <p className="starter-plan-note">Progress is saved on this device for this account and route. This is a practical checklist—not a live directory or legal, immigration, or financial advice.</p>
    </div>
  );
}

const navigation = [
  { id: 'overview', labelKey: 'nav.overview', icon: Home },
  { id: 'checklist', labelKey: 'nav.checklist', icon: Check },
  { id: 'planner', labelKey: 'nav.planner', icon: CalendarDays },
  { id: 'housing', labelKey: 'nav.housing', icon: Building2 },
  { id: 'work', labelKey: 'nav.work', icon: BriefcaseBusiness },
  { id: 'learning', labelKey: 'nav.learning', icon: GraduationCap },
  { id: 'community', labelKey: 'nav.community', icon: Compass },
  { id: 'map', labelKey: 'nav.map', icon: Map },
  { id: 'assistant', labelKey: 'nav.assistant', icon: MessageCircle },
];

const TOUR_STEPS = [
  {
    title: 'Welcome to SettleUp',
    description: 'Your overview brings together helpful next steps, a starter budget, and your current location.',
    page: 'overview',
  },
  {
    title: 'Explore your planning sections',
    description: 'Open your Move checklist and 30/90-day Move planner from the sidebar, then explore housing, work and income, learning, local essentials, and the map.',
    page: 'housing',
  },
  {
    title: 'Get to know the area',
    description: 'Map & location helps you explore a destination and find useful places nearby.',
    page: 'map',
  },
  {
    title: 'Ask SettleUp for help',
    description: 'Start with general guidance, then request current web sources whenever you want more detail.',
    page: 'assistant',
  },
  {
    title: 'Make SettleUp yours',
    description: 'Preferences lets you save your profile name, choose Light, Dark, or System appearance, and replay this tour.',
    page: 'preferences',
  },
];

const steps = [
  { title: 'Get to know your new city', note: 'Explore essential places nearby', icon: MapPin },
  { title: 'Plan your monthly budget', note: 'Estimate what it may cost to live here', icon: Wallet },
  { title: 'Find your next opportunity', note: 'Explore work, school, and support', icon: Sparkles },
];

const resources = [
  { category: 'HOUSING', title: 'Understand rental costs', detail: 'A quick guide to deposits, utilities, and lease basics.', icon: House, color: 'blue' },
  { category: 'EVERYDAY LIFE', title: 'Your first-week checklist', detail: 'Simple steps for getting settled in a new city.', icon: Check, color: 'green' },
  { category: 'MONEY', title: 'Build a starter budget', detail: 'Make room for essentials while you find your footing.', icon: Wallet, color: 'amber' },
];

const planningResources = [
  { category: 'HOUSING', title: 'Compare housing costs before you arrive', detail: 'Estimate rent and list the move-in costs to research in your destination.', icon: House, color: 'blue' },
  { category: 'EVERYDAY LIFE', title: 'Prepare for your first week', detail: 'Make a checklist of transport, documents, and everyday essentials to confirm.', icon: Check, color: 'green' },
  { category: 'MONEY', title: 'Plan an arrival budget', detail: 'Think through upfront costs and a monthly budget before your move.', icon: Wallet, color: 'amber' },
];

const movedResources = [
  { category: 'HOUSING', title: 'Review housing costs in your area', detail: 'Estimate rent and keep track of utilities, deposits, and lease questions.', icon: House, color: 'blue' },
  { category: 'EVERYDAY LIFE', title: 'Find nearby essentials', detail: 'Start a list of transit, groceries, pharmacies, libraries, and local support.', icon: Compass, color: 'green' },
  { category: 'MONEY', title: 'Build a local monthly budget', detail: 'Use your destination’s currency to plan for rent and other regular costs.', icon: Wallet, color: 'amber' },
];

const planningStarterSteps = [
  { id: 'housing-costs', title: 'Estimate housing and move-in costs', detail: 'Compare rent, deposits, utilities, and temporary accommodation.', action: 'budget', actionLabel: 'Open rent estimator', phase: 'before' },
  { id: 'documents', title: 'Prepare important documents', detail: 'Make a private list of documents to bring or verify; do not upload them here.', action: 'learning', actionLabel: 'Browse destination guides', phase: 'before' },
  { id: 'healthcare', title: 'Plan healthcare access', detail: 'Check how to register for care, prescriptions, or urgent help at your destination.', action: 'community', actionLabel: 'Browse local essentials', phase: 'first30' },
  { id: 'transport', title: 'Plan your first-week transport', detail: 'Note how you will reach housing and everyday services, then confirm routes and access needs.', action: 'map', actionLabel: 'Open map', phase: 'before' },
  { id: 'essentials', title: 'List first-week essentials', detail: 'Track groceries, pharmacies, childcare, and community support to find after arrival.', action: 'community', actionLabel: 'Browse local essentials', phase: 'first30' },
  { id: 'local-services', title: 'Connect with local services', detail: 'Save links for the services and community groups you may want to contact.', action: 'community', actionLabel: 'Browse local essentials', phase: 'last60' },
  { id: 'review-plan', title: 'Review your plan after settling in', detail: 'Update your budget and next steps based on your own experience.', action: 'planner', actionLabel: 'Open move planner', phase: 'last60' },
];

const movedStarterSteps = [
  { id: 'nearby-essentials', title: 'Find essentials near home', detail: 'Identify groceries, pharmacies, transit, and other places you may need regularly.', action: 'community', actionLabel: 'Browse local essentials', phase: 'first30' },
  { id: 'healthcare', title: 'Set up healthcare access', detail: 'Check how local care, prescriptions, and urgent help work where you live.', action: 'community', actionLabel: 'Browse local essentials', phase: 'first30' },
  { id: 'housing-costs', title: 'Review housing and utility costs', detail: 'Track rent, recurring bills, and any move-in costs that still need attention.', action: 'budget', actionLabel: 'Open rent estimator', phase: 'first30' },
  { id: 'documents', title: 'Check address and document updates', detail: 'Verify whether local address registration or document updates apply to you.', action: 'learning', actionLabel: 'Browse destination guides', phase: 'first30' },
  { id: 'work-support', title: 'Explore work and community support', detail: 'Note employment, education, language, or newcomer support you may want to find.', action: 'work', actionLabel: 'Explore work & income', phase: 'last60' },
  { id: 'local-services', title: 'Build your local support list', detail: 'Keep useful community and public-service links together for later.', action: 'community', actionLabel: 'Browse local essentials', phase: 'last60' },
  { id: 'review-plan', title: 'Review your budget and priorities', detail: 'Adjust your personal estimates and choose the next steps that matter to you.', action: 'planner', actionLabel: 'Open move planner', phase: 'last60' },
];

const pageDetails = {
  housing: {
    eyebrow: 'A place to call home',
    title: 'Make your next move with confidence.',
    description: 'Get a feel for housing costs, learn what to ask before signing, and plan for move-in expenses.',
    icon: House,
    cards: [
      { title: 'Estimate your rent', detail: 'See how a monthly rent target fits your take-home income.', icon: Wallet, label: 'BUDGET TOOL' },
      { title: 'Know before you sign', detail: 'Learn about deposits, lease terms, utilities, and renter questions.', icon: ShieldCheck, label: 'HOUSING GUIDE' },
      { title: 'Plan your move-in', detail: 'Account for common upfront costs beyond the first month of rent.', icon: Building2, label: 'CHECKLIST' },
    ],
  },
  work: {
    eyebrow: 'Work & income',
    title: 'Take the next step toward work.',
    description: 'Explore practical job-search starting points and learn what to prepare before applying.',
    icon: BriefcaseBusiness,
    cards: [
      { title: 'Get application-ready', detail: 'Gather work history, references, and a simple resume.', icon: Check, label: 'GET STARTED' },
      { title: 'Explore job resources', detail: 'Find workforce centers and community employment support.', icon: MapPin, label: 'LOCAL SUPPORT' },
      { title: 'Understand your paycheck', detail: 'Learn about pay schedules, taxes, and common deductions.', icon: Wallet, label: 'MONEY BASICS' },
    ],
  },
  learning: {
    eyebrow: 'Learning & education',
    title: 'Keep learning at your own pace.',
    description: 'Find a starting point for English classes, skills training, and continuing education.',
    icon: GraduationCap,
    cards: [
      { title: 'Practice English', detail: 'Explore libraries and community programs that may offer classes.', icon: BookOpen, label: 'LANGUAGE' },
      { title: 'Build new skills', detail: 'Look into short courses and career training in your area.', icon: Sparkles, label: 'TRAINING' },
      { title: 'Continue your education', detail: 'Get ready to compare programs, costs, and admission steps.', icon: GraduationCap, label: 'EDUCATION' },
    ],
  },
  community: {
    eyebrow: 'Local essentials',
    title: 'Get familiar with what’s around you.',
    description: 'Start a neighborhood checklist for the everyday places that make a city feel like home.',
    icon: Compass,
    cards: [
      { title: 'Public libraries', detail: 'A useful place to find books, internet access, and community programs.', icon: BookOpen, label: 'LEARN' },
      { title: 'Community support', detail: 'Find organizations that help newcomers navigate local services.', icon: HeartHandshake, label: 'GET SUPPORT' },
      { title: 'Everyday essentials', detail: 'Make a list of groceries, transit, pharmacies, and other basics.', icon: ShoppingBag, label: 'NEARBY' },
    ],
  },
};

function App({ user, onSignOut }) {
  const activityStorageKey = `${ACTIVITY_STORAGE_KEY}.${user.uid}`;
  const tourStorageKey = `${TOUR_STORAGE_KEY}.${user.uid}`;
  const interfacePreferencesKey = `${INTERFACE_PREFERENCES_KEY}.${user.uid}`;
  const initialDisplayName = user.displayName?.trim() || '';
  const initialNameDraft = capitalizeName(initialDisplayName);
  const [activePage, setActivePage] = useState('overview');
  const [location, setLocation] = useState({
    label: 'Omaha, NE, United States',
    country: 'United States',
    countryCode: 'US',
    currency: 'USD',
    center: [-95.9345, 41.2565],
    source: 'sample',
  });
  const [currentLocation, setCurrentLocation] = useState(null);
  const [currentPosition, setCurrentPosition] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [rent, setRent] = useState('1250');
  const [income, setIncome] = useState('4200');
  const [householdType, setHouseholdType] = useState('single');
  const [householdSize, setHouseholdSize] = useState('1');
  const [bedrooms, setBedrooms] = useState('1');
  const [housingNeeds, setHousingNeeds] = useState([]);
  const [workStatus, setWorkStatus] = useState('');
  const [currentRole, setCurrentRole] = useState('');
  const [showBudget, setShowBudget] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [showPremiumPrompt, setShowPremiumPrompt] = useState(false);
  const [question, setQuestion] = useState('');
  const [activityLoad] = useState(() => readSavedActivity(activityStorageKey));
  const [messages, setMessages] = useState(activityLoad.messages);
  const [privacyNotice, setPrivacyNotice] = useState(activityLoad.error);
  const [search, setSearch] = useState('');
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [nameDraft, setNameDraft] = useState(initialNameDraft);
  const [profileSaveMessage, setProfileSaveMessage] = useState('');
  const [profileSaveError, setProfileSaveError] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);
  const [tourStorageError, setTourStorageError] = useState('');
  const [origin, setOrigin] = useState('');
  const [startingPlace, setStartingPlace] = useState({
    label: '',
    country: '',
    countryCode: '',
    center: [],
  });
  const [destination, setDestination] = useState('');
  const [destinationPlace, setDestinationPlace] = useState({
    label: '',
    country: '',
    countryCode: '',
    center: [],
  });
  const [moveStatus, setMoveStatus] = useState('');
  const [starterPlanReady, setStarterPlanReady] = useState(false);
  const [completedStarterSteps, setCompletedStarterSteps] = useState([]);
  const [starterChecklistStorageMessage, setStarterChecklistStorageMessage] = useState('');
  const starterChecklistStorageKey = createChecklistStorageKey(
    user.uid,
    moveStatus,
    startingPlace.label,
    destinationPlace.label,
  );
  const [isSending, setIsSending] = useState(false);
  const [pendingGuide, setPendingGuide] = useState(null);
  const [usage, setUsage] = useState({
    plan: 'free',
    used: 0,
    limit: 20,
    remaining: 20,
    warning: false,
    searchConfigured: false,
    premiumAvailable: false,
  });
  const [planMode, setPlanMode] = useState('free');
  const [themeChoice, setThemeChoice] = useState('system');
  const [prefersDark, setPrefersDark] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const [interfacePreferences, setInterfacePreferences] = useState(DEFAULT_INTERFACE_PREFERENCES);
  const [interfacePreferencesReady, setInterfacePreferencesReady] = useState(false);
  const [interfacePreferencesError, setInterfacePreferencesError] = useState('');
  const watchId = useRef(null);
  const mapLookupController = useRef(null);
  const todayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date()).toUpperCase();
  const budgetShare = useMemo(() => {
    const monthlyIncome = Math.max(Number(income) || 0, 0);
    const monthlyRent = Math.max(Number(rent) || 0, 0);
    return monthlyIncome > 0 ? Math.round((monthlyRent / monthlyIncome) * 100) : 0;
  }, [income, rent]);

  const effectiveTheme = themeChoice === 'system'
    ? (prefersDark ? 'dark' : 'light')
    : themeChoice;
  const t = (key) => translate(interfacePreferences.locale, key);
  const movePlannerStorageKey = createMovePlannerStorageKey(
    user.uid,
    moveStatus,
    startingPlace.label,
    destinationPlace.label,
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemTheme = (event) => setPrefersDark(event.matches);
    setPrefersDark(media.matches);
    media.addEventListener('change', updateSystemTheme);
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (['light', 'dark', 'system'].includes(savedTheme)) setThemeChoice(savedTheme);
    } catch {
      setPrivacyNotice('Theme preference could not be read from this browser.');
    }
    setThemeReady(true);
    return () => media.removeEventListener('change', updateSystemTheme);
  }, []);

  useEffect(() => {
    if (!themeReady) return;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeChoice);
    } catch {
      setPrivacyNotice('Theme preference could not be saved in this browser.');
    }
  }, [themeChoice, themeReady]);

  useEffect(() => {
    try {
      setInterfacePreferences(readInterfacePreferences(localStorage, interfacePreferencesKey));
      setInterfacePreferencesError('');
    } catch (error) {
      setInterfacePreferencesError(error.message);
    } finally {
      setInterfacePreferencesReady(true);
    }
  }, [interfacePreferencesKey]);

  useEffect(() => {
    if (!interfacePreferencesReady || interfacePreferencesError) return;
    try {
      localStorage.setItem(interfacePreferencesKey, JSON.stringify(interfacePreferences));
    } catch {
      setInterfacePreferencesError('Accessibility preferences could not be saved in this browser.');
    }
  }, [interfacePreferences, interfacePreferencesError, interfacePreferencesKey, interfacePreferencesReady]);

  useEffect(() => {
    document.documentElement.lang = interfacePreferences.locale;
  }, [interfacePreferences.locale]);

  useEffect(() => {
    let completed = false;
    try {
      completed = localStorage.getItem(tourStorageKey) === 'true';
    } catch {
      setTourStorageError('This browser could not save tour progress. The tour may appear again next time.');
    }
    if (!completed) setIsTourOpen(true);
  }, [tourStorageKey]);

  useEffect(() => {
    if (!moveStatus || !startingPlace.label || !destinationPlace.label) {
      setCompletedStarterSteps([]);
      setStarterChecklistStorageMessage('');
      return;
    }

    try {
      const validStepIds = new Set(
        (moveStatus === 'moved' ? movedStarterSteps : planningStarterSteps).map((step) => step.id),
      );
      setCompletedStarterSteps(readChecklistProgress(localStorage, starterChecklistStorageKey, validStepIds));
      setStarterChecklistStorageMessage('');
    } catch {
      setCompletedStarterSteps([]);
      setStarterChecklistStorageMessage('Checklist progress could not be loaded from this browser.');
    }
  }, [starterChecklistStorageKey, moveStatus, startingPlace.label, destinationPlace.label]);

  useEffect(() => {
    document.documentElement.style.colorScheme = effectiveTheme;
  }, [effectiveTheme]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/usage')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'Usage information is unavailable.');
        return data;
      })
      .then((data) => {
        if (active) setUsage(data);
      })
      .catch(() => {
        if (active) setPrivacyNotice('Search usage could not be verified. Try again later.');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!tracking || !navigator.geolocation) return undefined;
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        setCurrentPosition({
          longitude: position.coords.longitude,
          latitude: position.coords.latitude,
          accuracy: position.coords.accuracy,
        });
      },
      (error) => {
        setTracking(false);
        setLocationMessage(`Live location stopped: ${error.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    };
  }, [tracking]);

  function navigate(page) {
    setActivePage(page);
    setMobileNavOpen(false);
    setSearch('');
  }

  function startTour() {
    setTourStepIndex(0);
    setIsTourOpen(true);
    navigate(TOUR_STEPS[0].page);
  }

  function finishTour() {
    try {
      localStorage.setItem(tourStorageKey, 'true');
      setTourStorageError('');
    } catch {
      setTourStorageError('This browser could not save tour progress. The tour may appear again next time.');
    }
    setIsTourOpen(false);
    setTourStepIndex(0);
  }

  function changeTourStep(direction) {
    const nextIndex = tourStepIndex + direction;
    if (nextIndex < 0) return;
    if (nextIndex >= TOUR_STEPS.length) {
      finishTour();
      return;
    }
    setTourStepIndex(nextIndex);
    navigate(TOUR_STEPS[nextIndex].page);
  }

  function selectLocation(place, source = 'search') {
    mapLookupController.current?.abort();
    mapLookupController.current = null;
    const countryCode = String(place.countryCode || '').toUpperCase();
    const currency = countryToCurrency[countryCode] || null;
    if (location.currency !== currency) {
      setRent('');
      setIncome('');
    }
    setLocation({ ...place, countryCode, currency, source });
    setLocationMessage('');
  }

  function chooseStartingPlace(place) {
    setStartingPlace(place);
    setOrigin(place.label);
    setStarterPlanReady(false);
  }

  function chooseDestinationPlace(place) {
    setDestinationPlace(place);
    setDestination(place.label);
    setStarterPlanReady(false);
    selectLocation(place, 'destination');
  }

  async function selectMapCoordinates(longitude, latitude) {
    mapLookupController.current?.abort();
    const controller = new AbortController();
    mapLookupController.current = controller;
    setTracking(false);
    setCurrentPosition(null);
    setLocationMessage('Looking up the place you clicked…');

    try {
      const response = await apiFetch(
        '/api/locations/reverse',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ latitude: Number(latitude.toFixed(3)), longitude: Number(longitude.toFixed(3)) }),
          signal: controller.signal,
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || 'Place lookup failed.');
      if (mapLookupController.current !== controller) return;
      mapLookupController.current = null;
      selectLocation(data.place, 'map');
      setLocationMessage(`Map location selected: ${data.place.label}.`);
    } catch (error) {
      if (error.name !== 'AbortError' && mapLookupController.current === controller) {
        mapLookupController.current = null;
        setLocationMessage(error.message);
      }
    }
  }

  function handleLocationError(error) {
    const message = error.code === 1
      ? 'Location permission was denied. You can still search for a place manually.'
      : error.code === 2
        ? 'Your device could not determine a location. Try searching for a city instead.'
        : error.code === 3
          ? 'Location lookup timed out. Try again when you have a clearer signal.'
          : 'Location could not be read. Try searching for a city instead.';
    setLocationMessage(message);
    setTracking(false);
  }

  function useCurrentLocation(startTracking = false) {
    if (!navigator.geolocation) {
      setLocationMessage('This browser does not support device location. Search for a place instead.');
      return;
    }

    if (!startTracking) setTracking(false);
    setLocationMessage('Waiting for your browser’s location permission…');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const coordinates = {
          longitude: position.coords.longitude,
          latitude: position.coords.latitude,
          accuracy: position.coords.accuracy,
        };
        setCurrentPosition(coordinates);
        if (startTracking) setTracking(true);
        try {
          const response = await apiFetch(
            '/api/locations/reverse',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                latitude: Number(coordinates.latitude.toFixed(3)),
                longitude: Number(coordinates.longitude.toFixed(3)),
              }),
            },
          );
          const data = await response.json();
          if (!response.ok) throw new Error(data.error?.message || 'Place name lookup failed.');
          const place = { ...data.place, source: 'device' };
          selectLocation(place, 'device');
          setCurrentLocation(place);
          setStartingPlace(place);
          setOrigin(place.label);
          setStarterPlanReady(false);
          setLocationMessage(startTracking
            ? 'Live location is on for this open app. Stop it any time.'
            : 'Your location was used once and is not being tracked.');
        } catch (error) {
          setLocationMessage(`${error.message} Your coordinates stay in memory only.`);
        }
      },
      handleLocationError,
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 },
    );
  }

  function stopTracking() {
    setTracking(false);
    setCurrentPosition(null);
    setLocationMessage('Live location stopped. Your coordinates were cleared from this session.');
  }

  async function askGuide(id, text, {
    requestWebSearch = false,
    acknowledgedWarning = false,
    cachedPlan = null,
  } = {}) {
    setIsSending(true);
    try {
      const response = await apiFetch('/api/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: text,
          origin,
          destination: destination || location.label,
          requestWebSearch,
          acknowledgedWarning,
          skipLocalAi: requestWebSearch && Boolean(cachedPlan),
          localAnswer: cachedPlan?.answer || '',
          localAiFailed: cachedPlan?.localAiFailed === true,
        }),
      });
      const data = await response.json();
      if (data.usage) setUsage(data.usage);
      if (response.status === 409 && data.error?.code === 'FREE_SEARCH_WARNING') {
        const plan = { answer: data.answer || '', localAiFailed: data.localAiFailed === true };
        setPendingGuide({ id, question: text, plan });
        setMessages((current) => current.map((message) =>
          message.id === id
            ? {
              ...message,
              pending: false,
              answer: data.answer || '',
              needsWebSearch: true,
              warning: data.error.message,
              webSearchRequested: false,
            }
            : message,
        ));
        return;
      }
      if (response.status === 429 && data.error?.code === 'FREE_SEARCH_LIMIT_REACHED') {
        setShowPremiumPrompt(true);
        setMessages((current) => current.map((message) =>
          message.id === id
            ? {
              ...message,
              pending: false,
              answer: data.answer || message.answer || '',
              sources: data.sources || [],
              needsWebSearch: true,
              localAiFailed: data.localAiFailed === true,
              webSearchRequested: true,
              error: '',
            }
            : message,
        ));
        return;
      }
      if (!response.ok) {
        if (data.answer || data.sources?.length || data.needsWebSearch) {
          setMessages((current) => current.map((message) =>
            message.id === id
              ? {
                ...message,
                pending: false,
                answer: data.answer || '',
                sources: data.sources || [],
                searchProvider: data.searchProvider || '',
                needsWebSearch: data.needsWebSearch === true,
                localAiFailed: data.localAiFailed === true,
                webSearchRequested: requestWebSearch,
                error: data.error?.message || 'The guide could not complete its answer.',
              }
              : message,
          ));
          return;
        }
        throw new Error(data.error?.message || 'The guide could not answer right now.');
      }
      setMessages((current) => current.map((message) =>
        message.id === id
          ? {
            ...message,
            pending: false,
            answer: data.answer,
            sources: data.sources || [],
            searchProvider: data.searchProvider || '',
            needsWebSearch: data.needsWebSearch === true,
            localAiFailed: data.localAiFailed === true,
            webSearchRequested: requestWebSearch,
            error: '',
          }
          : message,
      ));
    } catch (error) {
      setMessages((current) => current.map((message) =>
        message.id === id ? { ...message, pending: false, error: error.message } : message,
      ));
    } finally {
      setIsSending(false);
    }
  }

  async function sendQuestion(event) {
    event.preventDefault();
    const text = question.trim();
    if (!text || isSending) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setMessages((current) => [...current, { id, question: text, answer: '', sources: [], pending: true, error: '', webSearchRequested: false }]);
    setQuestion('');
    await askGuide(id, text);
  }

  async function findMoreGuideSources(id, text, cachedPlan) {
    if (isSending) return;
    setMessages((current) => current.map((message) =>
      message.id === id
        ? { ...message, pending: true, error: '', warning: '', webSearchRequested: true }
        : message,
    ));
    await askGuide(id, text, { requestWebSearch: true, cachedPlan });
  }

  async function confirmWebSearch() {
    if (!pendingGuide) return;
    const pending = pendingGuide;
    setPendingGuide(null);
    setMessages((current) => current.map((message) =>
      message.id === pending.id ? { ...message, pending: true, warning: '' } : message,
    ));
    await askGuide(pending.id, pending.question, {
      requestWebSearch: true,
      acknowledgedWarning: true,
      cachedPlan: pending.plan,
    });
  }

  function cancelWebSearch() {
    if (pendingGuide) {
      setMessages((current) => current.map((message) =>
        message.id === pendingGuide.id
          ? { ...message, warning: '', error: '', pending: false, webSearchRequested: false }
          : message,
      ));
    }
    setPendingGuide(null);
  }

  function endSession(saveActivity) {
    try {
      if (saveActivity) {
        const completedMessages = messages.filter((message) => !message.pending);
        localStorage.setItem(activityStorageKey, JSON.stringify(completedMessages));
        setPrivacyNotice('This session was saved on this device. You can delete it in Preferences.');
      } else {
        localStorage.removeItem(activityStorageKey);
        setMessages([]);
        setPrivacyNotice('This session was deleted and will not be kept after closing the app.');
      }
      setAssistantOpen(false);
      setActivityEndOpen(false);
    } catch {
      setPrivacyNotice('Could not update saved activity in this browser. The current conversation remains in memory.');
    }
  }

  function clearSavedActivity() {
    try {
      localStorage.removeItem(activityStorageKey);
      setMessages([]);
      setPrivacyNotice('Saved activity was deleted from this device.');
    } catch {
      setPrivacyNotice('Could not delete saved activity from this browser.');
    }
  }

  async function saveProfileName() {
    const nextName = capitalizeName(nameDraft);
    if (!nextName || nextName === displayName) return;

    setIsSavingProfile(true);
    setProfileSaveMessage('');
    setProfileSaveError(false);
    try {
      await updateProfile(user, { displayName: nextName });
      setDisplayName(nextName);
      setNameDraft(nextName);
      setProfileSaveMessage('Your name has been saved to your account.');
    } catch {
      setProfileSaveError(true);
      setProfileSaveMessage('We could not save your name. Check your connection and try again.');
    } finally {
      setIsSavingProfile(false);
    }
  }

  const isOverview = activePage === 'overview';
  const page = pageDetails[activePage];
  const formattedDisplayName = capitalizeName(displayName);
  const hasUnsavedProfileName = capitalizeName(nameDraft) !== displayName;
  const firstName = formattedDisplayName.split(/\s+/)[0] || 'there';
  const relevantResources = moveStatus === 'planning'
    ? planningResources
    : moveStatus === 'moved'
      ? movedResources
      : resources;
  const starterChecklist = moveStatus === 'moved' ? movedStarterSteps : planningStarterSteps;
  const completedStarterStepCount = starterChecklist.filter((step) => completedStarterSteps.includes(step.id)).length;
  const starterChecklistProgress = starterChecklist.length
    ? Math.round((completedStarterStepCount / starterChecklist.length) * 100)
    : 0;
  const filteredResources = relevantResources.filter((resource) =>
    `${resource.title} ${resource.detail} ${resource.category}`.toLowerCase().includes(search.toLowerCase()),
  );

  function toggleStarterStep(stepId) {
    const nextCompleted = toggleChecklistStep(completedStarterSteps, stepId);
    setCompletedStarterSteps(nextCompleted);

    try {
      localStorage.setItem(starterChecklistStorageKey, JSON.stringify(nextCompleted));
      setStarterChecklistStorageMessage('');
    } catch {
      setStarterChecklistStorageMessage('Progress is shown for this session but could not be saved in this browser.');
    }
  }

  async function handleSignOut() {
    try {
      await onSignOut();
    } catch (error) {
      setPrivacyNotice(error.message || 'Could not sign out. Please try again.');
    }
  }

  return (
    <div
      className="app-shell"
      data-theme={effectiveTheme}
      data-text-size={interfacePreferences.textSize}
      data-reduced-motion={interfacePreferences.reduceMotion ? 'true' : 'false'}
    >
      {mobileNavOpen && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Compass size={21} strokeWidth={2.2} /></div>
          <span>settle<span className="brand-accent">up</span></span>
          <button className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}><X size={19} /></button>
        </div>
        <div className="nav-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {navigation.map(({ id, labelKey, icon: Icon }) => (
            <button key={id} className={`nav-item ${activePage === id ? 'active' : ''}`} aria-current={activePage === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon size={18} strokeWidth={1.9} /><span>{t(labelKey)}</span>
              {id === 'overview' && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="support-card">
            <div className="support-icon"><HeartHandshake size={18} /></div>
            <strong>A little help goes a long way.</strong>
            <span>Find a good place to start.</span>
            <button onClick={() => navigate('community')}>Explore support <ArrowRight size={14} /></button>
          </div>
          <button className={`nav-item settings-link ${activePage === 'preferences' ? 'active' : ''}`} aria-current={activePage === 'preferences' ? 'page' : undefined} onClick={() => navigate('preferences')}><Settings size={18} /><span>Preferences</span></button>
          <a className="public-about-link" href="#/about"><BookOpen size={16} /> About SettleUp</a>
          <InstallAppButton className="install-app-control--sidebar" />
          <div className="profile-row">
            <div className="avatar">{displayName.trim().charAt(0).toUpperCase() || 'A'}</div>
            <div className="profile-text"><strong>{formattedDisplayName || 'Add your name'}</strong><span>{user.email}</span></div>
            <button className="icon-button profile-menu" aria-label="Sign out" title="Sign out" onClick={handleSignOut}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={21} /></button>
          <div className="breadcrumbs">
            <button className="home-shortcut" aria-label="Go to home" title="Go to home" onClick={() => navigate('overview')}>
              <Home size={14} /><span>Home</span>
            </button>
            <span className="crumb-slash">/</span>
            <strong>{isOverview ? t('nav.overview') : activePage === 'preferences' ? 'Preferences' : t(navigation.find((item) => item.id === activePage)?.labelKey || '')}</strong>
          </div>
          <div className="topbar-actions">
            <LocationPicker location={location} onSelectLocation={selectLocation} compact />
            <button className="help-button" onClick={() => setAssistantOpen(true)}><CircleHelp size={17} /><span>Get help</span></button>
          </div>
        </header>

        <div className="page-content">
          {isOverview ? (
            <>
              <section className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> {todayLabel}</div>
                  <h1>A fresh start, <span>one step at a time.</span></h1>
                  <p className="welcome-copy">Hi {firstName}, settling into a new place is a lot. Let’s make the next step a little clearer.</p>
                </div>
                <div className="welcome-art" aria-hidden="true">
                  <div className="sun-shape" />
                  <div className="art-hill art-hill-back" />
                  <div className="art-hill art-hill-front" />
                  <div className="art-house"><div className="house-roof" /><div className="house-body"><i /><i /></div></div>
                  <div className="art-path" />
                </div>
              </section>

              <section className="onboarding-card">
                <div className="onboarding-heading">
                  <div className="title-icon location-icon"><Compass size={18} /></div>
                  <div>
                    <span className="section-kicker">START WITH YOUR MOVE</span>
                    <h2>Where are you starting, and where are you headed?</h2>
                    <p>{moveStatus === 'moved'
                      ? 'Tell us where you moved from and where you are now to get a practical settling-in checklist.'
                      : 'Choose two places to get a practical starter checklist. You can explore a destination without traveling there.'}</p>
                  </div>
                </div>
                <div className="move-status-choice" role="group" aria-label="Your moving status">
                  <span>Which best describes you?</span>
                  <button
                    className={moveStatus === 'planning' ? 'selected' : ''}
                    aria-pressed={moveStatus === 'planning'}
                    onClick={() => {
                      setMoveStatus('planning');
                      setStarterPlanReady(false);
                    }}
                  >
                    I’m planning to move
                  </button>
                  <button
                    className={moveStatus === 'moved' ? 'selected' : ''}
                    aria-pressed={moveStatus === 'moved'}
                    onClick={() => {
                      setMoveStatus('moved');
                      setStarterPlanReady(false);
                    }}
                  >
                    I’ve already moved
                  </button>
                </div>
                <div className="onboarding-fields">
                  <div className="onboarding-place-field">
                    <label>{moveStatus === 'moved' ? 'Where did you move from?' : 'Starting from'}</label>
                    <LocationPicker
                      location={startingPlace}
                      onSelectLocation={chooseStartingPlace}
                      ariaLabel="Starting city"
                    />
                    <button className="use-location-link" onClick={() => useCurrentLocation(false)}>
                      <Crosshair size={14} /> Use my current location once
                    </button>
                  </div>
                  <div className="onboarding-arrow" aria-hidden="true"><ArrowRight size={20} /></div>
                  <div className="onboarding-place-field">
                    <label>{moveStatus === 'moved' ? 'Where did you move to?' : 'Moving to or exploring'}</label>
                    <LocationPicker
                      location={destinationPlace}
                      onSelectLocation={chooseDestinationPlace}
                      ariaLabel="Destination city or country"
                    />
                    <span className="onboarding-field-note">Search any city or country.</span>
                  </div>
                </div>
                <div className="onboarding-footer">
                  <button
                    className="primary-button"
                    disabled={!moveStatus || !startingPlace.label || !destinationPlace.label}
                    onClick={() => {
                      setStarterPlanReady(true);
                      navigate('checklist');
                    }}
                  >
                    {moveStatus === 'moved' ? 'Build my settling-in checklist' : 'Build my moving checklist'} <ArrowRight size={16} />
                  </button>
                  <span><ShieldCheck size={14} /> No account needed. Device location is only used if you choose it.</span>
                </div>
                {locationMessage && <div className="location-status" role="status">{locationMessage}</div>}
                {starterPlanReady && (
                  <StarterPlan
                    moveStatus={moveStatus}
                    startingPlace={startingPlace}
                    destinationPlace={destinationPlace}
                    steps={starterChecklist}
                    completedSteps={completedStarterSteps}
                    completedStepCount={completedStarterStepCount}
                    progress={starterChecklistProgress}
                    onToggleStep={toggleStarterStep}
                    onNavigate={navigate}
                    onBudget={() => setShowBudget(true)}
                    storageMessage={starterChecklistStorageMessage}
                  />
                )}
              </section>

              {startingPlace.label && destinationPlace.label && (
                <CurrencyConverter
                  fromPlace={location}
                  toPlace={startingPlace}
                  fromCurrency={location.currency}
                  toCurrency={currencyForPlace(startingPlace)}
                  amount={rent}
                  onAmountChange={setRent}
                  moveStatus={moveStatus}
                />
              )}

              <section className="journey-card">
                <div className="journey-heading">
                  <div><span className="section-kicker">YOUR SETTLE-IN PLAN</span><h2>Start with what matters to you.</h2></div>
                  <span className="progress-pill"><span /> 3 starting points</span>
                </div>
                <div className="step-list">
                  {steps.map(({ title, note, icon: Icon }, index) => (
                    <button className="step-item" key={title} onClick={() => navigate(index === 1 ? 'housing' : index === 2 ? 'work' : 'community')}>
                      <span className="step-icon"><Icon size={17} /></span>
                      <span className="step-copy"><strong>{title}</strong><small>{note}</small></span>
                      <span className="step-arrow"><ArrowRight size={17} /></span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="overview-grid">
                <div className="budget-card">
                  <div className="card-title-row">
                    <div className="title-icon budget-icon"><Wallet size={18} /></div>
                    <span className="section-kicker">A LITTLE PLANNING</span>
                    <button className="text-link" onClick={() => setShowBudget(true)}>Open estimator <ArrowUpRight size={14} /></button>
                  </div>
                  <h2>What could rent look like?</h2>
                  <p className="muted-copy">Try a few numbers to see how rent may fit your monthly income.</p>
                  <div className="rent-summary">
                    <div><span>Monthly rent</span><strong>{formatCurrency(rent, location.currency)}</strong></div>
                    <div className="rent-divider" />
                    <div><span>Share of income</span><strong>{budgetShare}% <small>of take-home</small></strong></div>
                    <span className={`budget-status ${budgetShare > 35 ? 'status-warn' : ''}`}><span />{budgetShare > 35 ? 'Worth reviewing' : 'A starting estimate'}</span>
                  </div>
                  <div className="budget-bar"><span style={{ width: `${Math.min(budgetShare, 100)}%` }} /></div>
                  <div className="budget-scale"><span>0%</span><span>30% is a common guideline</span><span>100%</span></div>
                </div>

                <div className="location-card">
                  <div className="location-card-top"><div className="title-icon location-icon"><MapPin size={18} /></div><span className="section-kicker">YOUR STARTING CITY</span><button className="icon-button dots-button" aria-label="More city options"><span>···</span></button></div>
                  <h2>{location.label || 'Add your city'}</h2>
                  <p className="muted-copy">{location.currency ? `Local currency: ${location.currency}.` : 'Currency data is not available for this location.'} Choose a place to update your map and estimates.</p>
                  <div className="city-note">
                    <div className="city-note-icon"><Sparkles size={16} /></div>
                    <div><strong>Make it yours</strong><span>Update your location to personalize the experience.</span></div>
                  </div>
                  <button className="text-link city-link" onClick={() => navigate('map')}>Edit location <ArrowRight size={14} /></button>
                </div>
              </section>

              <section className="resource-section">
                <div className="section-heading">
                  <div><span className="section-kicker">A GOOD PLACE TO BEGIN</span><h2>Helpful, right now.</h2></div>
                  <button className="view-all" onClick={() => navigate('community')}>See all resources <ArrowRight size={15} /></button>
                </div>
                <div className="resource-grid">
                  {filteredResources.map((resource) => {
                    const Icon = resource.icon;
                    return <button className="resource-card" key={resource.title} onClick={() => navigate(resource.category === 'HOUSING' ? 'housing' : resource.category === 'MONEY' ? 'housing' : 'community')}>
                      <div className={`resource-icon ${resource.color}`}><Icon size={18} /></div>
                      <span className="resource-category">{resource.category}</span>
                      <strong>{resource.title}</strong>
                      <p>{resource.detail}</p>
                      <span className="resource-arrow"><ArrowUpRight size={16} /></span>
                    </button>;
                  })}
                  {filteredResources.length === 0 && <div className="empty-search">No starter guides match “{search}”. Try a different search.</div>}
                </div>
              </section>
              <div className="prototype-note"><ShieldCheck size={14} /> The profile and city start with sample details. Estimates are for planning only, not financial or legal advice.</div>
            </>
          ) : activePage === 'checklist' ? (
            <section className="section-page checklist-page">
              <div className="section-hero">
                <div className="section-hero-copy">
                  <div className="eyebrow"><span className="eyebrow-line" /> A PLAN THAT FITS YOUR MOVE</div>
                  <h1>Your checklist, <span>one step at a time.</span></h1>
                  <p>Keep practical next steps for planning a move or settling into your new place in one easy-to-find section.</p>
                </div>
                <div className="section-hero-icon"><Check size={46} strokeWidth={1.4} /></div>
              </div>
              {starterPlanReady && moveStatus && startingPlace.label && destinationPlace.label ? (
                <section className="onboarding-card">
                  <StarterPlan
                    moveStatus={moveStatus}
                    startingPlace={startingPlace}
                    destinationPlace={destinationPlace}
                    steps={starterChecklist}
                    completedSteps={completedStarterSteps}
                    completedStepCount={completedStarterStepCount}
                    progress={starterChecklistProgress}
                    onToggleStep={toggleStarterStep}
                    onNavigate={navigate}
                    onBudget={() => setShowBudget(true)}
                    storageMessage={starterChecklistStorageMessage}
                  />
                </section>
              ) : (
                <section className="onboarding-card checklist-setup-card">
                  <span className="section-kicker">MAKE IT PERSONAL</span>
                  <h2>Start with your moving status and route.</h2>
                  <p>Choose whether you are planning a move or have already moved, then select both places. Your checklist and 30/90-day timeline will be tailored to that route.</p>
                  <button className="primary-button" onClick={() => navigate('overview')}>
                    Set up my checklist <ArrowRight size={16} />
                  </button>
                </section>
              )}
            </section>
          ) : activePage === 'planner' ? (
            <MovePlanner
              key={movePlannerStorageKey}
              storageKey={movePlannerStorageKey}
              moveStatus={moveStatus}
              destination={destinationPlace.label}
              steps={starterChecklist}
              completedStepIds={completedStarterSteps}
              onToggleStep={toggleStarterStep}
              storageMessage={starterChecklistStorageMessage}
              currency={currencyForPlace(destinationPlace)}
              locale={interfacePreferences.locale}
              onSetupRoute={() => navigate('overview')}
            />
          ) : activePage === 'map' ? (
            <MapPage
              location={location}
              onSelectLocation={selectLocation}
              onMapClick={selectMapCoordinates}
              currentPosition={currentPosition}
              tracking={tracking}
              locationMessage={locationMessage}
              onUseCurrentLocation={useCurrentLocation}
              onStopTracking={stopTracking}
            />
          ) : activePage === 'housing' ? (
            <HousingPage
              location={location}
              startingPlace={startingPlace}
              destinationPlace={destinationPlace}
              moveStatus={moveStatus}
              income={income}
              setIncome={setIncome}
              rent={rent}
              setRent={setRent}
              householdType={householdType}
              setHouseholdType={setHouseholdType}
              householdSize={householdSize}
              setHouseholdSize={setHouseholdSize}
              bedrooms={bedrooms}
              setBedrooms={setBedrooms}
              housingNeeds={housingNeeds}
              setHousingNeeds={setHousingNeeds}
              usage={usage}
              setUsage={setUsage}
              onFreeSearchLimit={() => setShowPremiumPrompt(true)}
            />
          ) : activePage === 'work' ? (
            <WorkPage
              location={location}
              workStatus={workStatus}
              setWorkStatus={setWorkStatus}
              currentRole={currentRole}
              setCurrentRole={setCurrentRole}
              usage={usage}
              setUsage={setUsage}
              onFreeSearchLimit={() => setShowPremiumPrompt(true)}
            />
          ) : activePage === 'learning' ? (
            <LearningPage location={location} moveStatus={moveStatus} usage={usage} setUsage={setUsage} onFreeSearchLimit={() => setShowPremiumPrompt(true)} />
          ) : activePage === 'community' ? (
            <LocalEssentialsPage location={location} moveStatus={moveStatus} usage={usage} setUsage={setUsage} onFreeSearchLimit={() => setShowPremiumPrompt(true)} />
          ) : activePage === 'assistant' ? (
            <AssistantPage onOpenChat={() => setAssistantOpen(true)} firstName={firstName} />
          ) : activePage === 'preferences' ? (
            <PreferencesPage
              nameDraft={nameDraft}
              hasUnsavedProfileName={hasUnsavedProfileName}
              setNameDraft={(value) => {
                setNameDraft(value);
                setProfileSaveMessage('');
              }}
              onSave={saveProfileName}
              isSavingProfile={isSavingProfile}
              profileSaveMessage={profileSaveMessage}
              profileSaveError={profileSaveError}
              themeChoice={themeChoice}
              onThemeChange={setThemeChoice}
              onReplayTour={startTour}
              tourStorageError={tourStorageError}
              locale={interfacePreferences.locale}
              onLocaleChange={(locale) => {
                setInterfacePreferences((current) => ({ ...current, locale }));
                setInterfacePreferencesError('');
              }}
              textSize={interfacePreferences.textSize}
              onTextSizeChange={(textSize) => {
                setInterfacePreferences((current) => ({ ...current, textSize }));
                setInterfacePreferencesError('');
              }}
              reduceMotion={interfacePreferences.reduceMotion}
              onReduceMotionChange={(reduceMotion) => {
                setInterfacePreferences((current) => ({ ...current, reduceMotion }));
                setInterfacePreferencesError('');
              }}
              preferencesError={interfacePreferencesError}
            />
          ) : (
            <SectionPage page={page} onBudget={() => setShowBudget(true)} search={search} setSearch={setSearch} />
          )}
        </div>
      </main>

      <button className="assistant-fab" onClick={() => setAssistantOpen(true)} aria-label="Open SettleUp guide">
        <span className="fab-sparkle"><Sparkles size={16} /></span><span>Ask SettleUp</span><MessageCircle size={17} />
      </button>

      {showBudget && <BudgetModal rent={rent} setRent={setRent} income={income} setIncome={setIncome} share={budgetShare} currency={location.currency} onClose={() => setShowBudget(false)} />}
      {assistantOpen && (
        <AssistantPanel
          messages={messages}
          question={question}
          setQuestion={setQuestion}
          firstName={firstName}
          isSending={isSending}
          usage={usage}
          onSend={sendQuestion}
          onFindMoreSources={findMoreGuideSources}
          onConfirmWebSearch={confirmWebSearch}
          onCancelWebSearch={cancelWebSearch}
          onClose={() => setAssistantOpen(false)}
        />
      )}
      {showPremiumPrompt && <PremiumPrompt usage={usage} onClose={() => setShowPremiumPrompt(false)} />}
      {isTourOpen && (
        <AppTour
          step={TOUR_STEPS[tourStepIndex]}
          stepIndex={tourStepIndex}
          totalSteps={TOUR_STEPS.length}
          storageError={tourStorageError}
          onBack={() => changeTourStep(-1)}
          onNext={() => changeTourStep(1)}
          onSkip={finishTour}
        />
      )}
    </div>
  );
}

function CurrencyConverter({
  fromPlace,
  toPlace,
  fromCurrency,
  toCurrency,
  amount,
  onAmountChange,
  moveStatus,
  readOnlyAmount = false,
  compact = false,
}) {
  const [rateInfo, setRateInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (!fromCurrency || !toCurrency || fromCurrency === toCurrency) {
      setRateInfo(null);
      setError('');
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    async function loadRate() {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ from: fromCurrency, to: toCurrency });
        if (refreshKey > 0) params.set('refresh', 'true');
        const response = await apiFetch(`/api/currency/rate?${params}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'The currency rate is unavailable.');
        if (!Number.isFinite(data.rate) || data.rate <= 0) throw new Error('The currency service returned an invalid rate.');
        setRateInfo(data);
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setRateInfo(null);
          setError(requestError.message);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadRate();
    return () => controller.abort();
  }, [fromCurrency, toCurrency, refreshKey]);

  const numericAmount = Number(amount);
  const convertedAmount = rateInfo && amount.trim() && Number.isFinite(numericAmount) && numericAmount >= 0
    ? numericAmount * rateInfo.rate
    : null;
  const formattedRate = rateInfo
    ? new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 }).format(rateInfo.rate)
    : '';
  const rateDate = rateInfo
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${rateInfo.date}T00:00:00Z`))
    : '';
  const isMoved = moveStatus === 'moved';
  const heading = isMoved
    ? 'Compare current rent with where you moved from.'
    : moveStatus === 'planning'
      ? 'Preview destination rent in your starting currency.'
      : 'See your rent in both currencies.';
  const amountLabel = isMoved
    ? `Current monthly rent in ${fromCurrency}`
    : moveStatus === 'planning'
      ? `Estimated destination rent in ${fromCurrency}`
      : `Monthly rent target in ${fromCurrency}`;
  const convertedLabel = isMoved
    ? `Equivalent in your previous location (${toCurrency})`
    : `Equivalent in your starting location (${toCurrency})`;
  const sourceAmount = amount.trim() && Number.isFinite(numericAmount) && numericAmount >= 0
    ? formatCurrency(numericAmount, fromCurrency)
    : '—';

  return (
    <section className={`currency-converter-card ${compact ? 'currency-converter-compact' : ''}`}>
      <div className="currency-converter-heading">
        <div>
          <span className="section-kicker">CURRENCY CONVERTER</span>
          <h2>{heading}</h2>
        </div>
        {fromCurrency !== toCurrency && (
          <button type="button" className="secondary-button currency-refresh" onClick={() => setRefreshKey((current) => current + 1)} disabled={loading} aria-label="Refresh exchange rate">
            <RefreshCw size={14} /> {loading ? 'Updating…' : 'Refresh rate'}
          </button>
        )}
      </div>

      {!fromCurrency || !toCurrency ? (
        <p className="currency-converter-message">We couldn’t identify the currency for both selected places.</p>
      ) : fromCurrency === toCurrency ? (
        <p className="currency-converter-message">
          {isMoved
            ? `${fromPlace.label} (current) and ${toPlace.label} (where you moved from)`
            : moveStatus === 'planning'
              ? `${fromPlace.label} (destination) and ${toPlace.label} (starting location)`
              : `${fromPlace.label} and ${toPlace.label}`} both use {fromCurrency}; a currency conversion isn’t needed.
        </p>
      ) : (
        <>
          <div className="currency-place-pair">
            <span>{fromPlace.label} <strong>{fromCurrency}</strong></span>
            <ArrowRight size={16} aria-hidden="true" />
            <span>{toPlace.label} <strong>{toCurrency}</strong></span>
          </div>
          <div className="currency-converter-values">
            {readOnlyAmount ? (
              <div className="currency-rent-source">
                <span>{amountLabel}</span>
                <strong>{sourceAmount}</strong>
              </div>
            ) : (
              <label className="currency-amount-input" htmlFor="conversion-amount">
                <span>{amountLabel}</span>
                <input id="conversion-amount" type="number" inputMode="decimal" min="0" step="any" value={amount} onChange={(event) => onAmountChange(event.target.value)} />
              </label>
            )}
            <div className="currency-converted-output">
              <span>{convertedLabel}</span>
              <strong>{convertedAmount === null ? '—' : formatCurrency(convertedAmount, toCurrency)}</strong>
            </div>
          </div>
          {loading && <p className="currency-rate-status" role="status">Loading latest reference rate…</p>}
          {error && <p className="currency-rate-error" role="alert">{error}</p>}
          {rateInfo && !loading && (
            <p className="currency-rate-status" role="status">
              1 {fromCurrency} = {formattedRate} {toCurrency} · Rate dated {rateDate} · Frankfurter reference data
            </p>
          )}
        </>
      )}
      <p className="currency-converter-disclaimer">This amount is linked to your Housing rent estimate. Reference rate only, not a live transaction quote; rates update periodically and exchange providers may use different rates or add fees. Only currency codes are requested; your rent amount stays in this browser.</p>
    </section>
  );
}

function LocationPicker({
  location,
  onSelectLocation,
  compact = false,
  ariaLabel = 'Search for a city or place',
}) {
  const [query, setQuery] = useState(location.label);
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setQuery(location.label);
    setSearchEnabled(false);
  }, [location.label]);

  useEffect(() => {
    const searchTerm = query.trim();
    if (!open || !searchEnabled || searchTerm.length < 2) {
      setResults([]);
      setSearching(false);
      setError('');
      return undefined;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setSearching(true);
      setError('');
      try {
        const response = await apiFetch('/api/locations/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: searchTerm }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'Place search is unavailable.');
        setResults(data.places || []);
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setResults([]);
          setError(requestError.message);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [query, open, searchEnabled]);

  function choosePlace(place) {
    onSelectLocation(place);
    setQuery(place.label);
    setOpen(false);
    setSearchEnabled(false);
    setResults([]);
    setError('');
  }

  return (
    <div className={`location-picker ${compact ? 'location-picker-compact' : ''}`}>
      <label className="location-picker-control">
        <MapPin size={compact ? 16 : 17} />
        <input
          aria-label={ariaLabel}
          aria-expanded={open && query.trim().length >= 2}
          autoComplete="off"
          value={query}
          placeholder="Search a city or place"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setSearchEnabled(true);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        />
        {searching ? <span className="search-status">Searching…</span> : null}
      </label>
      {open && query.trim().length >= 2 && (
        <div className="location-results" role="listbox" aria-label="Place search results">
          {searching && <div className="location-result-message">Searching places…</div>}
          {!searching && error && <div className="location-result-message location-result-error">{error}</div>}
          {!searching && !error && results.length === 0 && <div className="location-result-message">No places found. Try a nearby city or country.</div>}
          {!searching && results.map((place) => (
            <button
              type="button"
              role="option"
              aria-selected="false"
              className="location-result"
              key={place.id}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choosePlace(place)}
            >
              <MapPin size={15} />
              <span><strong>{place.label}</strong><small>{place.country || 'Location result'}</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function MapPage({
  location,
  onSelectLocation,
  onMapClick,
  currentPosition,
  tracking,
  locationMessage,
  onUseCurrentLocation,
  onStopTracking,
}) {
  const [mapProvider, setMapProvider] = useState('openfreemap');
  return (
    <section className="section-page map-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> EXPLORE A PLACE</div>
          <h1>Find your bearings, wherever you are.</h1>
          <p>Search a city or country to explore it on the map. Your selected place updates the local currency used by planning tools.</p>
        </div>
        <div className="section-hero-icon"><Map size={46} strokeWidth={1.35} /></div>
      </div>

      <div className="map-toolbar">
        <div className="map-place-control">
          <span className="section-kicker">EXPLORE LOCATION</span>
          <LocationPicker location={location} onSelectLocation={onSelectLocation} />
        </div>
        <div className="map-location-actions">
          <button className="secondary-button" onClick={() => onUseCurrentLocation(false)}>
            <Crosshair size={16} /> Use my location once
          </button>
          {tracking ? (
            <button className="secondary-button tracking-button" onClick={onStopTracking}>
              <X size={15} /> Stop live location
            </button>
          ) : (
            <button className="secondary-button" onClick={() => onUseCurrentLocation(true)}>
              <MapPin size={16} /> Start live location
            </button>
          )}
        </div>
      </div>
      <div className="map-provider-row">
        <div className="map-provider-switch" role="group" aria-label="Map provider">
          <button
            className={mapProvider === 'openfreemap' ? 'selected' : ''}
            aria-pressed={mapProvider === 'openfreemap'}
            onClick={() => setMapProvider('openfreemap')}
          >
            OpenFreeMap <span>Free</span>
          </button>
          <button
            className={mapProvider === 'google' ? 'selected' : ''}
            aria-pressed={mapProvider === 'google'}
            disabled={!googleMapsApiKey}
            title={googleMapsApiKey ? 'Use Google Maps' : 'Set VITE_GOOGLE_MAPS_API_KEY to enable'}
            onClick={() => setMapProvider('google')}
          >
            Google Maps {!googleMapsApiKey && <span>Needs API key</span>}
          </button>
        </div>
        {!googleMapsApiKey && <small className="map-provider-help">Google Maps is optional. Add a restricted browser key to .env.local to enable it; the free map stays the default.</small>}
      </div>

      {locationMessage && <div className="location-status" role="status">{locationMessage}</div>}

      <div className="map-summary">
        <span><MapPin size={15} /> {location.label}</span>
        <strong>{location.currency || 'Currency unavailable'}</strong>
        {currentPosition && <small>{tracking ? 'Live location is on' : 'Device location used once'} · accuracy about {Math.round(currentPosition.accuracy)} m</small>}
      </div>
      <p className="map-click-hint"><MapPin size={14} /> Click or tap the map to select a nearby place.</p>
      <LocationMap
        location={location}
        currentPosition={currentPosition}
        provider={mapProvider}
        apiKey={googleMapsApiKey}
        onMapClick={onMapClick}
      />
      <div className="local-data-note map-privacy-note">
        <ShieldCheck size={17} />
        <div>
          <strong>Location and map privacy</strong>
          <span>
            Device location is requested only when you choose it and stays in memory. {mapProvider === 'google'
              ? 'Google Maps receives your IP address and the selected map area.'
              : 'OpenFreeMap receives your IP address and visible map area.'} Place searches and rounded reverse-lookup coordinates go to Photon.
          </span>
        </div>
      </div>
    </section>
  );
}

function LocationMap({ location, currentPosition, provider, apiKey, onMapClick }) {
  if (provider === 'google') {
    return <GoogleMapView location={location} currentPosition={currentPosition} apiKey={apiKey} onMapClick={onMapClick} />;
  }
  return <OpenFreeMapView location={location} currentPosition={currentPosition} onMapClick={onMapClick} />;
}

function MapErrorNotice({ message, onRetry }) {
  return (
    <div className="map-error" role="alert">
      <span>{message}</span>
      <button type="button" className="secondary-button" onClick={onRetry}>Try again</button>
    </div>
  );
}

function OpenFreeMapView({ location, currentPosition, onMapClick }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const cameraCenterRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);
  const locationRef = useRef({ location, currentPosition });
  const [mapError, setMapError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  locationRef.current = { location, currentPosition };

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current) return undefined;
    let cancelled = false;
    let map;
    let marker;
    let onError;
    let handleClick;
    setMapError('');

    Promise.all([
      import('maplibre-gl'),
      import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
      import('maplibre-gl/dist/maplibre-gl.css'),
    ]).then(([maplibre, worker]) => {
      if (cancelled || !containerRef.current) return;
      maplibre.setWorkerUrl(worker.default);
      const { location: currentLocation, currentPosition: currentDevicePosition } = locationRef.current;
      const center = currentDevicePosition
        ? [currentDevicePosition.longitude, currentDevicePosition.latitude]
        : currentLocation.center;
      cameraCenterRef.current = center;
      map = new maplibre.Map({
        container: containerRef.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center,
        zoom: currentDevicePosition ? 13 : 11,
        attributionControl: true,
      });
      marker = new maplibre.Marker({ color: '#2868ee' })
        .setLngLat(center)
        .addTo(map);
      onError = (event) => {
        if (event.error) setMapError('Map tiles could not be loaded. Check your connection and try again.');
      };
      handleClick = (event) => {
        onMapClickRef.current(event.lngLat.lng, event.lngLat.lat);
      };
      map.addControl(new maplibre.NavigationControl(), 'top-right');
      map.on('error', onError);
      map.on('click', handleClick);
      map.on('load', () => setMapError(''));
      mapRef.current = map;
      markerRef.current = marker;
    }).catch((error) => {
      if (!cancelled) {
        console.error('OpenFreeMap could not be initialized.', error);
        setMapError('The map could not load. Check your connection and try again.');
      }
    });

    return () => {
      cancelled = true;
      if (!map) return;
      map.off('error', onError);
      map.off('click', handleClick);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      cameraCenterRef.current = null;
    };
  }, [retryCount]);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    const center = currentPosition
      ? [currentPosition.longitude, currentPosition.latitude]
      : location.center;
    markerRef.current.setLngLat(center);
    if (shouldRecenterMap(cameraCenterRef.current, center)) {
      cameraCenterRef.current = center;
      mapRef.current.flyTo({
        center,
        zoom: currentPosition ? 13 : 11,
        duration: 500,
        essential: true,
      });
    }
  }, [location.center, currentPosition?.longitude, currentPosition?.latitude]);

  return (
    <div className="map-frame">
      <div className="map-canvas" ref={containerRef} aria-label={`Map centered on ${location.label}`} />
      {mapError && <MapErrorNotice message={mapError} onRetry={() => setRetryCount((count) => count + 1)} />}
    </div>
  );
}

function GoogleMapView({ location, currentPosition, apiKey, onMapClick }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const cameraCenterRef = useRef(null);
  const clickListenerRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);
  const locationRef = useRef({ location, currentPosition });
  const [mapError, setMapError] = useState('');
  const [retryCount, setRetryCount] = useState(0);

  locationRef.current = { location, currentPosition };

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    let cancelled = false;
    setMapError('');
    loadGoogleMaps(apiKey)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        const { location: currentLocation, currentPosition: currentDevicePosition } = locationRef.current;
        const center = currentDevicePosition
          ? { lat: currentDevicePosition.latitude, lng: currentDevicePosition.longitude }
          : { lat: currentLocation.center[1], lng: currentLocation.center[0] };
        const map = new maps.Map(containerRef.current, {
          center,
          zoom: currentDevicePosition ? 13 : 11,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: true,
        });
        const marker = new maps.Marker({
          map,
          position: center,
          title: currentLocation.label,
        });
        cameraCenterRef.current = [center.lng, center.lat];
        clickListenerRef.current = map.addListener('click', (event) => {
          if (event.latLng) onMapClickRef.current(event.latLng.lng(), event.latLng.lat());
        });
        mapRef.current = map;
        markerRef.current = marker;
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Google Maps could not be initialized.', error);
          setMapError('The Google map is unavailable. Check your connection or map setup, then try again.');
        }
      });

    return () => {
      cancelled = true;
      clickListenerRef.current?.remove();
      clickListenerRef.current = null;
      if (markerRef.current) markerRef.current.setMap(null);
      markerRef.current = null;
      mapRef.current = null;
      cameraCenterRef.current = null;
    };
  }, [apiKey, retryCount]);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    const center = currentPosition
      ? { lat: currentPosition.latitude, lng: currentPosition.longitude }
      : { lat: location.center[1], lng: location.center[0] };
    markerRef.current.setPosition(center);
    const nextCenter = [center.lng, center.lat];
    if (shouldRecenterMap(cameraCenterRef.current, nextCenter)) {
      cameraCenterRef.current = nextCenter;
      mapRef.current.panTo(center);
      mapRef.current.setZoom(currentPosition ? 13 : 11);
    }
  }, [location.center, currentPosition?.longitude, currentPosition?.latitude]);

  return (
    <div className="map-frame">
      <div className="map-canvas" ref={containerRef} aria-label={`Google map centered on ${location.label}`} />
      {mapError && <MapErrorNotice message={mapError} onRetry={() => setRetryCount((count) => count + 1)} />}
    </div>
  );
}

function ResourceSearch({ category, topic, location, usage, setUsage, buttonLabel, resultsHeading, onFreeSearchLimit }) {
  const [results, setResults] = useState([]);
  const [answer, setAnswer] = useState('');
  const [searchProvider, setSearchProvider] = useState('');
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [error, setError] = useState('');
  const [usageWarning, setUsageWarning] = useState('');
  const [pendingSearch, setPendingSearch] = useState(null);
  const [showMorePrompt, setShowMorePrompt] = useState(false);
  const [webSearchRequested, setWebSearchRequested] = useState(false);
  const requestControllerRef = useRef(null);

  useEffect(() => {
    requestControllerRef.current?.abort();
    setResults([]);
    setAnswer('');
    setSearchProvider('');
    setFallbackUsed(false);
    setError('');
    setSearching(false);
    setSearchingWeb(false);
    setUsageWarning('');
    setPendingSearch(null);
    setShowMorePrompt(false);
    setWebSearchRequested(false);
    return () => requestControllerRef.current?.abort();
  }, [category, topic, location.label]);

  async function searchResources(searchTopic, requestWebSearch = false, acknowledgedWarning = false, cachedPlan = null) {
    if (!searchTopic.trim() || searching) return;

    const controller = new AbortController();
    requestControllerRef.current = controller;
    setSearching(true);
    setSearchingWeb(requestWebSearch);
    setError('');
    setUsageWarning('');
    if (!requestWebSearch) {
      setPendingSearch(null);
      setAnswer('');
      setSearchProvider('');
      setResults([]);
      setFallbackUsed(false);
      setShowMorePrompt(false);
      setWebSearchRequested(false);
    }
    try {
      const response = await apiFetch('/api/resources/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          category,
          topic: searchTopic,
          location: location.label,
          requestWebSearch,
          acknowledgedWarning,
          skipLocalAi: requestWebSearch && Boolean(cachedPlan),
          localAnswer: cachedPlan?.answer || '',
          localAiFailed: cachedPlan?.localAiFailed === true,
        }),
      });
      const data = await response.json();
      if (response.status === 409 && data.error?.code === 'FREE_SEARCH_WARNING') {
        if (data.usage) setUsage(data.usage);
        setAnswer(data.answer || '');
        setSearchProvider(data.searchProvider || 'ollama');
        setPendingSearch({
          topic: searchTopic,
          answer: data.answer || '',
          localAiFailed: data.localAiFailed === true,
        });
        setShowMorePrompt(false);
        setUsageWarning(data.error.message);
        return;
      }
      if (data.usage) setUsage(data.usage);
      setAnswer(data.answer || '');
      setSearchProvider(data.searchProvider || '');
      setResults(Array.isArray(data.sources) ? data.sources : []);
      setFallbackUsed(data.fallbackUsed === true);
      setWebSearchRequested(requestWebSearch);
      setShowMorePrompt(!requestWebSearch && (Boolean(data.answer) || data.needsWebSearch === true));
      setPendingSearch({
        topic: searchTopic,
        answer: data.answer || '',
        localAiFailed: data.localAiFailed === true,
      });
      if (response.status === 429 && data.error?.code === 'FREE_SEARCH_LIMIT_REACHED') {
        setShowMorePrompt(false);
        setError('No web search was made. You can continue with the general guidance.');
        onFreeSearchLimit();
        return;
      }
      if (!response.ok) {
        setError(data.error?.message || 'In-app search could not be completed.');
        return;
      }

      const sources = Array.isArray(data.sources) ? data.sources : [];
      if (sources.length === 0 && data.searchProvider !== 'ollama') {
        setError(data.fallbackSkippedByQuota
          ? 'No matching sources were found. The official-source follow-up was skipped because a monthly search safety limit was reached.'
          : data.fallbackUsed
          ? `No direct matches were found. We also checked ${data.fallbackLabel || 'government sources'} but found no matching pages. Try a broader search.`
          : 'No matching sources were found. Try a broader search.');
      }
    } catch (requestError) {
      if (requestError.name !== 'AbortError') setError(requestError.message);
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
        setSearchingWeb(false);
      }
    }
  }

  const privacyNote = category === 'housing'
    ? 'Choosing Find current sources sends the selected location, bedroom count, and chosen home features to Brave Search. Income and household size are not sent.'
    : category === 'jobs'
      ? 'Choosing Find current sources sends the job role and selected location to Brave Search. Employer, income, and account details are not sent.'
      : 'Choosing Find current sources sends only a general topic and selected location to Brave Search; no personal details are included.';

  return (
    <div className="in-app-resource-search">
      <button
        type="button"
        className="primary-button resource-search-button"
        onClick={() => searchResources(topic)}
        disabled={!topic.trim() || searching}
      >
        {searching ? searchingWeb ? 'Searching current sources…' : 'Preparing guidance…' : buttonLabel} <ArrowRight size={14} />
      </button>
      <p className="resource-search-note">
        Start with general guidance. A web lookup is sent only if you request current sources. {privacyNote}
        {' '}{usage?.searchConfigured
          ? `${usage.remaining} of ${usage.limit} free web searches remain this month.`
          : 'Current web sources are not configured yet.'}
      </p>

      {usageWarning && (
        <div className="knowledge-search-warning" role="alert">
          <p>{usageWarning}</p>
          <div>
            <button type="button" className="primary-button" disabled={searching} onClick={() => pendingSearch && searchResources(pendingSearch.topic, true, true, pendingSearch)}>Continue with free search</button>
            <button type="button" className="secondary-button" onClick={() => { setUsageWarning(''); setShowMorePrompt(true); }}>Cancel</button>
          </div>
        </div>
      )}
      {searching && <p className="knowledge-search-status" role="status">{searchingWeb ? 'Looking for current web sources…' : 'Preparing a helpful starting point…'}</p>}
      {error && <p className="knowledge-search-error" role="alert">{error}</p>}
      {answer && (
        <section className="ollama-search-answer" aria-live="polite">
          <span className="section-kicker">A HELPFUL STARTING POINT</span>
          <p>{answer}</p>
          <small>General guidance; confirm details that may change with the original source.</small>
        </section>
      )}
      {showMorePrompt && !webSearchRequested && (
        <div className="knowledge-search-followup">
          <p>Would you like more specific, up-to-date information?</p>
          <button type="button" className="primary-button" disabled={searching} onClick={() => pendingSearch && searchResources(pendingSearch.topic, true, false, pendingSearch)}>
            Find current sources <ArrowRight size={14} />
          </button>
        </div>
      )}
      {results.length > 0 && (
        <section className="knowledge-results resource-search-results" aria-live="polite">
          <div className="section-toolbar">
            <div>
              <span className="section-kicker">{fallbackUsed ? 'GOVERNMENT INFORMATION' : 'CURRENT WEB SOURCES'}</span>
              <h2>{resultsHeading}</h2>
            </div>
            <span className="knowledge-result-count">{results.length} sources</span>
          </div>
          {fallbackUsed && <p className="resource-search-fallback">{'No direct matches found. Showing government-domain results for '}{category === 'housing' ? 'housing policies and tenant resources.' : 'related public services and policies.'}</p>}
          <div className="knowledge-result-list">
            {results.map((result) => (
              <article className="knowledge-result-card" key={result.url}>
                <h3>{result.title}</h3>
                <span className="knowledge-source-domain">
                  {result.domain} · {result.isGovernmentSource ? 'Government domain' : 'External source'}
                </span>
                <SourcePageDate pageDate={result.pageDate} />
                <p>{result.description || 'Open the source to read more details.'}</p>
                <a className="text-link" href={result.url} target="_blank" rel="noreferrer">View original source <ExternalLink size={14} /></a>
              </article>
            ))}
          </div>
          <div className="local-data-note"><ShieldCheck size={17} /><div><strong>Verify important details with the source.</strong><span>Government domains are prioritized when available, but the label does not verify each page or claim. Listings, employers, and services are not independently verified; confirm availability, eligibility, laws, and contact details before acting.</span></div></div>
        </section>
      )}
    </div>
  );
}

function HousingPage({
  location,
  startingPlace,
  destinationPlace,
  moveStatus,
  income,
  setIncome,
  rent,
  setRent,
  householdType,
  setHouseholdType,
  householdSize,
  setHouseholdSize,
  bedrooms,
  setBedrooms,
  housingNeeds,
  setHousingNeeds,
  usage,
  setUsage,
  onFreeSearchLimit,
}) {
  const needs = [
    { id: 'pets', label: 'Pet-friendly', searchTerm: 'pet friendly' },
    { id: 'transit', label: 'Near public transit', searchTerm: 'near public transit' },
    { id: 'schools', label: 'Schools or childcare nearby', searchTerm: 'near schools childcare' },
    { id: 'accessible', label: 'Accessibility features', searchTerm: 'accessible' },
    { id: 'furnished', label: 'Furnished', searchTerm: 'furnished' },
    { id: 'utilities', label: 'Utilities included', searchTerm: 'utilities included' },
  ];
  const incomeAmount = Math.max(0, Number(income) || 0);
  const rentAmount = Math.max(0, Number(rent) || 0);
  const rentShare = incomeAmount > 0 ? Math.round((rentAmount / incomeAmount) * 100) : null;
  const referenceRent = incomeAmount * 0.3;
  const bedroomLabel = bedrooms === '0'
    ? 'studio'
    : `${bedrooms}${bedrooms === '3+' ? ' bedroom' : bedrooms === '1' ? ' bedroom' : ' bedrooms'}`;
  const selectedSearchTerms = needs
    .filter((need) => housingNeeds.includes(need.id))
    .map((need) => need.searchTerm);
  const searchQuery = `${bedroomLabel} rentals ${selectedSearchTerms.join(' ')}`.trim();

  function toggleNeed(id) {
    setHousingNeeds((current) => current.includes(id)
      ? current.filter((need) => need !== id)
      : [...current, id]);
  }

  return (
    <section className="section-page housing-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> A PLACE TO CALL HOME</div>
          <h1>Find a home that fits your plans.</h1>
          <p>Set your household needs and rent target, then search housing sources for {location.label} without leaving SettleUp.</p>
        </div>
        <div className="section-hero-icon"><House size={48} strokeWidth={1.35} /></div>
      </div>

      <div className="housing-planner-grid">
        <section className="planner-card">
          <span className="section-kicker">YOUR HOUSING PLAN</span>
          <h2>Who will live in the home?</h2>
          <div className="choice-group" role="group" aria-label="Who will live in the home?">
            <button type="button" className={householdType === 'single' ? 'selected' : ''} aria-pressed={householdType === 'single'} onClick={() => { setHouseholdType('single'); setHouseholdSize('1'); }}>Just me</button>
            <button type="button" className={householdType === 'family' ? 'selected' : ''} aria-pressed={householdType === 'family'} onClick={() => { setHouseholdType('family'); if (Number(householdSize) < 2) setHouseholdSize('2'); }}>Family or household</button>
          </div>
          {householdType === 'family' && (
            <label className="input-label" htmlFor="household-size">People in the household
              <select id="household-size" value={householdSize} onChange={(event) => setHouseholdSize(event.target.value)}>
                {['2', '3', '4', '5', '6+'].map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
          )}
          <label className="input-label" htmlFor="bedroom-count">Bedrooms
            <select id="bedroom-count" value={bedrooms} onChange={(event) => setBedrooms(event.target.value)}>
              <option value="0">Studio</option>
              <option value="1">1 bedroom</option>
              <option value="2">2 bedrooms</option>
              <option value="3+">3+ bedrooms</option>
            </select>
          </label>
          <label className="input-label" htmlFor="monthly-income">Monthly take-home income
            <span>Used only for the on-screen planning comparison.</span>
          </label>
          <div className="money-input">{currencySymbol(location.currency) && <b>{currencySymbol(location.currency)}</b>}<input id="monthly-income" type="number" inputMode="decimal" min="0" step="any" value={income} onChange={(event) => setIncome(event.target.value)} /></div>
          <label className="input-label" htmlFor="target-rent">Target monthly rent
            <span>Rent only; utilities and other costs may be extra.</span>
          </label>
          <div className="money-input">{currencySymbol(location.currency) && <b>{currencySymbol(location.currency)}</b>}<input id="target-rent" type="number" inputMode="decimal" min="0" step="any" value={rent} onChange={(event) => setRent(event.target.value)} /></div>
          {startingPlace.label && destinationPlace.label && (
            <CurrencyConverter
              fromPlace={location}
              toPlace={startingPlace}
              fromCurrency={location.currency}
              toCurrency={currencyForPlace(startingPlace)}
              amount={rent}
              onAmountChange={setRent}
              moveStatus={moveStatus}
              readOnlyAmount
              compact
            />
          )}
          <fieldset className="housing-needs">
            <legend>What matters in a home?</legend>
            <div className="housing-needs-grid">
              {needs.map((need) => (
                <label className="housing-need" key={need.id}>
                  <input type="checkbox" checked={housingNeeds.includes(need.id)} onChange={() => toggleNeed(need.id)} />
                  <span>{need.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <div className="housing-results">
          <section className="planner-card affordability-card">
            <span className="section-kicker">A ROUGH BUDGET CHECK</span>
            <h2>Compare rent with income.</h2>
            {rentShare === null ? (
              <p className="planner-copy">Add monthly take-home income to see a planning comparison.</p>
            ) : (
              <>
                <div className="affordability-summary"><span>Your target rent</span><strong>{formatCurrency(rentAmount, location.currency)} <small>/ month</small></strong></div>
                <div className="affordability-summary"><span>30% of take-home income</span><strong>{formatCurrency(referenceRent, location.currency)} <small>/ month</small></strong></div>
                <div className="budget-bar"><span style={{ width: `${Math.min(rentShare, 100)}%` }} /></div>
                <p className="planner-copy">{rentShare}% of the entered take-home income. {rentAmount <= referenceRent ? 'This is at or below the simple 30% planning reference.' : 'This is above the simple 30% planning reference.'}</p>
              </>
            )}
            <p className="planner-caveat">This is only a rough comparison, not a financial recommendation or a landlord’s qualification rule. It does not account for bills, debt, deposits, local prices, or household circumstances.</p>
          </section>

          <section className="planner-card search-card">
            <span className="section-kicker">EXPLORE HOUSING SOURCES</span>
            <h2>Look for options around {location.label}.</h2>
            <p className="planner-copy">{householdType === 'family' ? `For a household of ${householdSize}, consider space, nearby schools or childcare, transit, and the total cost of utilities.` : 'Compare commute, transit, utilities, lease terms, and move-in costs as well as the rent.'}</p>
            <ResourceSearch
              category="housing"
              topic={searchQuery}
              location={location}
              usage={usage}
              setUsage={setUsage}
              onFreeSearchLimit={onFreeSearchLimit}
              buttonLabel="Search listings and housing information"
              resultsHeading={`Housing sources for ${location.label}`}
            />
          </section>
        </div>
      </div>
    </section>
  );
}

function WorkPage({ location, workStatus, setWorkStatus, currentRole, setCurrentRole, usage, setUsage, onFreeSearchLimit }) {
  const role = currentRole.trim();

  return (
    <section className="section-page work-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> WORK & INCOME</div>
          <h1>Find a useful next step for work.</h1>
          <p>We’ll tailor starting points to whether you already have a job, and to your selected area: {location.label}.</p>
        </div>
        <div className="section-hero-icon"><BriefcaseBusiness size={48} strokeWidth={1.35} /></div>
      </div>

      <section className="planner-card work-status-card">
        <span className="section-kicker">YOUR STARTING POINT</span>
        <h2>Do you have a job right now?</h2>
        <div className="choice-group" role="group" aria-label="Do you have a job right now?">
          <button type="button" className={workStatus === 'yes' ? 'selected' : ''} aria-pressed={workStatus === 'yes'} onClick={() => setWorkStatus('yes')}>Yes, I’m working</button>
          <button type="button" className={workStatus === 'no' ? 'selected' : ''} aria-pressed={workStatus === 'no'} onClick={() => setWorkStatus('no')}>No, I’m looking</button>
        </div>
      </section>

      {workStatus === 'yes' && (
        <div className="work-recommendations">
          <section className="planner-card">
            <span className="section-kicker">BUILD ON YOUR EXPERIENCE</span>
            <h2>What kind of work do you do?</h2>
            <p className="planner-copy">Enter a role or type of work to find similar openings and employers in your selected area.</p>
            <label className="input-label" htmlFor="current-role">Current role or type of work</label>
            <div className="money-input"><input id="current-role" type="text" maxLength={100} value={currentRole} onChange={(event) => setCurrentRole(event.target.value)} placeholder="For example, warehouse associate" /></div>
            {role && (
              <ResourceSearch
                category="jobs"
                topic={`similar ${role} job openings and employers`}
                location={location}
                usage={usage}
                setUsage={setUsage}
                onFreeSearchLimit={onFreeSearchLimit}
                buttonLabel="Search similar jobs in SettleUp"
                resultsHeading={`Job sources for ${role} in ${location.label}`}
              />
            )}
          </section>
        </div>
      )}

      {workStatus === 'no' && (
        <div className="work-recommendations">
          <section className="planner-card">
            <span className="section-kicker">GET STARTED IN YOUR AREA</span>
            <h2>Start with local support and practical preparation.</h2>
            <ol className="work-starting-points">
              <li><strong>Find public employment support.</strong><span>Look for an official workforce center or government employment service in {location.label}.</span></li>
              <li><strong>Check newcomer and community programs.</strong><span>Libraries, settlement groups, and community organizations may offer resume help, language practice, or job-search support.</span></li>
              <li><strong>Prepare before applying.</strong><span>Gather your work history and references; check work eligibility, credential recognition, and licensing with relevant official sources.</span></li>
            </ol>
            <ResourceSearch
              category="employment-support"
              topic="government employment services workforce centers and newcomer career support"
              location={location}
              usage={usage}
              setUsage={setUsage}
              onFreeSearchLimit={onFreeSearchLimit}
              buttonLabel="Search local employment support in SettleUp"
              resultsHeading={`Employment support in ${location.label}`}
            />
          </section>
        </div>
      )}

      <p className="work-roadmap-note">SettleUp does not publish listings, submit applications, endorse employers, or offer a vouching service. Search results come from third parties and should be checked with the original source.</p>
    </section>
  );
}

function LearningPage({ location, moveStatus, usage, setUsage, onFreeSearchLimit }) {
  const [topicFilter, setTopicFilter] = useState('');
  const [topicQuery, setTopicQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchAnswer, setSearchAnswer] = useState('');
  const [searchProvider, setSearchProvider] = useState('');
  const [resultsTopic, setResultsTopic] = useState('');
  const [resultsFallback, setResultsFallback] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [usageWarning, setUsageWarning] = useState('');
  const [pendingSearch, setPendingSearch] = useState(null);
  const [showMorePrompt, setShowMorePrompt] = useState(false);
  const [webSearchRequested, setWebSearchRequested] = useState(false);
  const statusDescription = moveStatus === 'planning'
    ? 'Preview the essentials and save ideas to check before you arrive.'
    : moveStatus === 'moved'
      ? 'Get oriented locally and find things to explore as you settle in.'
      : 'Explore practical information about your selected location.';
  const learningTopics = [
    {
      title: 'Getting around',
      detail: 'Find official public transit options, fares, routes, accessibility, and ways to get around without a car.',
      query: 'public transportation transit routes fares',
      label: 'TRANSPORT',
      icon: Map,
    },
    {
      title: 'Driving and a licence',
      detail: 'Look for official driver licensing, licence transfer, road rules, and vehicle registration information.',
      query: 'official driver license licence requirements transfer',
      label: 'DRIVING',
      icon: Crosshair,
    },
    {
      title: 'Local laws and everyday rules',
      detail: 'Check government sources for local rules, required documents, and practical obligations that may differ from where you live now.',
      query: 'official local laws regulations resident guide',
      label: 'LOCAL KNOW-HOW',
      icon: ShieldCheck,
    },
    {
      title: 'Services and local expectations',
      detail: 'Explore newcomer guides to healthcare access, public services, local customs, and everyday routines.',
      query: 'newcomer guide public services local customs',
      label: 'EVERYDAY LIFE',
      icon: HeartHandshake,
    },
    {
      title: 'Places and experiences',
      detail: 'Find parks, museums, community events, and free or low-cost things to do now or plan for later.',
      query: 'free low cost things to do parks museums events',
      label: 'EXPLORE',
      icon: Compass,
    },
  ];
  const filteredTopics = learningTopics.filter((item) =>
    `${item.title} ${item.detail} ${item.label}`.toLowerCase().includes(topicFilter.trim().toLowerCase()),
  );

  async function searchKnowledge(topic, requestWebSearch = false, acknowledgedWarning = false, cachedPlan = null) {
    const searchTerm = topic.trim();
    if (!searchTerm || searching) return;

    setSearching(true);
    setSearchingWeb(requestWebSearch);
    setSearchError('');
    setUsageWarning('');
    if (!requestWebSearch) {
      setPendingSearch(null);
      setResults([]);
      setSearchAnswer('');
      setSearchProvider('');
      setResultsTopic('');
      setResultsFallback(false);
      setShowMorePrompt(false);
      setWebSearchRequested(false);
    }
    try {
      const response = await apiFetch('/api/resources/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: 'learning',
          topic: searchTerm,
          location: location.label,
          requestWebSearch,
          acknowledgedWarning,
          skipLocalAi: requestWebSearch && Boolean(cachedPlan),
          localAnswer: cachedPlan?.answer || '',
          localAiFailed: cachedPlan?.localAiFailed === true,
        }),
      });
      const data = await response.json();
      if (response.status === 409 && data.error?.code === 'FREE_SEARCH_WARNING') {
        if (data.usage) setUsage(data.usage);
        setSearchAnswer(data.answer || '');
        setSearchProvider(data.searchProvider || 'ollama');
        setPendingSearch({
          topic: searchTerm,
          answer: data.answer || '',
          localAiFailed: data.localAiFailed === true,
        });
        setShowMorePrompt(false);
        setUsageWarning(data.error.message);
        return;
      }
      if (data.usage) setUsage(data.usage);
      setSearchAnswer(data.answer || '');
      setSearchProvider(data.searchProvider || '');
      setResults(Array.isArray(data.sources) ? data.sources : []);
      setResultsFallback(data.fallbackUsed === true);
      setResultsTopic(data.topic || searchTerm);
      setWebSearchRequested(requestWebSearch);
      setShowMorePrompt(!requestWebSearch && (Boolean(data.answer) || data.needsWebSearch === true));
      setPendingSearch({
        topic: searchTerm,
        answer: data.answer || '',
        localAiFailed: data.localAiFailed === true,
      });
      if (response.status === 429 && data.error?.code === 'FREE_SEARCH_LIMIT_REACHED') {
        setShowMorePrompt(false);
        setSearchError('No web search was made. You can continue with the general guidance.');
        onFreeSearchLimit();
        return;
      }
      if (!response.ok) {
        setSearchError(data.error?.message || 'Knowledge search could not be completed.');
        return;
      }

      if (!data.sources?.length && data.searchProvider !== 'ollama') {
        setSearchError(data.fallbackSkippedByQuota
          ? 'No matching sources were found. The official-source follow-up was skipped because a monthly search safety limit was reached.'
          : data.fallbackUsed
          ? `No direct matches were found. We also checked ${data.fallbackLabel || 'government sources'} but found no matching pages. Try a broader topic.`
          : 'No matching sources were found. Try a broader topic.');
      }
    } catch (error) {
      setSearchError(error.message);
    } finally {
      setSearching(false);
    }
  }

  function submitTopicSearch(event) {
    event.preventDefault();
    searchKnowledge(topicQuery);
  }

  function cancelUsageWarning() {
    setUsageWarning('');
    setShowMorePrompt(true);
  }

  return (
    <section className="section-page learning-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR DESTINATION GUIDE</div>
          <h1>Get to know {location.label}.</h1>
          <p>{statusDescription} Learn about local essentials, rules, and things you might want to experience.</p>
        </div>
        <div className="section-hero-icon"><GraduationCap size={48} strokeWidth={1.35} /></div>
      </div>

      <div className="section-toolbar">
        <div><span className="section-kicker">EXPLORE A TOPIC</span><h2>Knowledge for your next chapter.</h2></div>
        <label className="search-field"><Search size={16} /><input value={topicFilter} onChange={(event) => setTopicFilter(event.target.value)} placeholder="Find a topic" aria-label="Find a destination topic" /></label>
      </div>

      <div className="learning-topic-grid">
        {filteredTopics.map(({ title, detail, query, label, icon: Icon }) => (
          <article className="section-resource-card learning-topic-card" key={title}>
            <div className="resource-icon blue"><Icon size={19} /></div>
            <span className="resource-category">{label}</span>
            <h3>{title}</h3>
            <p>{detail}</p>
            <button type="button" className="text-link" disabled={searching} onClick={() => searchKnowledge(query)}>Show information <ArrowRight size={14} /></button>
          </article>
        ))}
        {filteredTopics.length === 0 && <div className="empty-search">No topic cards match that text.</div>}
      </div>

      <section className="planner-card learning-custom-search">
        <span className="section-kicker">LOOK UP SOMETHING ELSE</span>
        <h2>What would you like to know about this place?</h2>
        <p className="planner-copy">Start with general guidance. If you request current sources, only your topic and selected location are sent to Brave Search; account details and saved chat are not included.</p>
        <form className="learning-custom-search-row" onSubmit={submitTopicSearch}>
          <label className="search-field"><Search size={16} /><input maxLength={180} value={topicQuery} onChange={(event) => {
            setTopicQuery(event.target.value);
            setResults([]);
            setSearchAnswer('');
            setSearchProvider('');
            setResultsTopic('');
            setResultsFallback(false);
            setSearchError('');
            setUsageWarning('');
            setPendingSearch(null);
            setShowMorePrompt(false);
            setWebSearchRequested(false);
          }} placeholder="For example, recycling or getting a driver licence" aria-label="Search a destination topic" /></label>
          <button type="submit" className="primary-button" disabled={!topicQuery.trim() || searching}>{searching ? searchingWeb ? 'Searching current sources…' : 'Preparing guidance…' : 'Search this place'} <ArrowRight size={14} /></button>
        </form>
        <p className="knowledge-privacy-note">
          Start with general guidance. A web lookup is sent only if you request current sources. Web queries share the topic and selected location; results may be incomplete or outdated. {usage.searchConfigured ? `${usage.remaining} of ${usage.limit} free web searches remain this month.` : 'Current web sources are not configured yet.'}
        </p>
      </section>

      {usageWarning && (
        <div className="knowledge-search-warning" role="alert">
          <p>{usageWarning}</p>
          <div>
            <button type="button" className="primary-button" disabled={searching} onClick={() => pendingSearch && searchKnowledge(pendingSearch.topic, true, true, pendingSearch)}>Continue with free search</button>
            <button type="button" className="secondary-button" onClick={cancelUsageWarning}>Cancel</button>
          </div>
        </div>
      )}
      {searching && <p className="knowledge-search-status" role="status">{searchingWeb ? 'Looking for current web sources…' : 'Preparing a helpful starting point…'}</p>}
      {searchError && <p className="knowledge-search-error" role="alert">{searchError}</p>}
      {searchAnswer && (
        <section className="ollama-search-answer" aria-live="polite">
          <span className="section-kicker">A HELPFUL STARTING POINT</span>
          <p>{searchAnswer}</p>
          <small>General guidance; confirm details that may change with the original source.</small>
        </section>
      )}
      {showMorePrompt && !webSearchRequested && (
        <div className="knowledge-search-followup">
          <p>Would you like more specific, up-to-date information?</p>
          <button type="button" className="primary-button" disabled={searching} onClick={() => pendingSearch && searchKnowledge(pendingSearch.topic, true, false, pendingSearch)}>
            Find current sources <ArrowRight size={14} />
          </button>
        </div>
      )}
      {results.length > 0 && (
        <section className="knowledge-results" aria-live="polite">
          <div className="section-toolbar">
            <div><span className="section-kicker">{resultsFallback ? 'GOVERNMENT INFORMATION' : 'CURRENT WEB SOURCES'}</span><h2>{resultsFallback ? 'Government sources related to your topic' : `${resultsTopic} in ${location.label}`}</h2></div>
            <span className="knowledge-result-count">{results.length} sources</span>
          </div>
          {resultsFallback && <p className="resource-search-fallback">No direct matches found. Showing government-domain information related to your topic.</p>}
          <div className="knowledge-result-list">
            {results.map((result) => (
              <article className="knowledge-result-card" key={result.url}>
                <h3>{result.title}</h3>
                <span className="knowledge-source-domain">{result.domain} · {result.isGovernmentSource ? 'Government domain' : 'External source'}</span>
                <SourcePageDate pageDate={result.pageDate} />
                <p>{result.description || 'Open the source to read more details.'}</p>
                <a className="text-link" href={result.url} target="_blank" rel="noreferrer">View original source <ExternalLink size={14} /></a>
              </article>
            ))}
          </div>
          <div className="local-data-note"><ShieldCheck size={17} /><div><strong>Check important details with the original source.</strong><span>Official government domains are prioritized when available, but that label does not verify a page or its claims. Search summaries may be incomplete or outdated; verify laws, licensing, transit, and public-service information with the relevant authority.</span></div></div>
        </section>
      )}
    </section>
  );
}

function LocalEssentialsPage({ location, moveStatus, usage, setUsage, onFreeSearchLimit }) {
  const [topic, setTopic] = useState('');
  const statusDescription = moveStatus === 'planning'
    ? `Explore services to look for before your move to ${location.label}.`
    : moveStatus === 'moved'
      ? `Find everyday services and places in your new area, ${location.label}.`
      : `Search for everyday services and community places in ${location.label}.`;
  const suggestedTopics = [
    { label: 'Groceries & pharmacies', query: 'grocery stores supermarkets food banks and pharmacies', icon: ShoppingBag },
    { label: 'Health services', query: 'health clinics urgent care and hospitals', icon: HeartHandshake },
    { label: 'Transit & mobility', query: 'public transport routes fares and mobility services', icon: Map },
    { label: 'Libraries & community support', query: 'public libraries newcomer services and community support', icon: BookOpen },
  ];

  return (
    <section className="section-page community-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> LOCAL ESSENTIALS</div>
          <h1>Find everyday services in {location.label}.</h1>
          <p>{statusDescription} Search results stay in SettleUp and include links to their original sources.</p>
        </div>
        <div className="section-hero-icon"><Compass size={48} strokeWidth={1.35} /></div>
      </div>

      <section className="planner-card community-search-card">
        <span className="section-kicker">SEARCH LOCAL SERVICES</span>
        <h2>What do you need to find?</h2>
        <p className="planner-copy">Choose a starting topic or search for another service in {location.label}.</p>
        <div className="choice-group community-topic-choices" aria-label="Suggested local service topics">
          {suggestedTopics.map(({ label, query, icon: TopicIcon }) => (
            <button
              key={label}
              type="button"
              className={topic === query ? 'selected' : ''}
              aria-pressed={topic === query}
              onClick={() => setTopic(query)}
            >
              <TopicIcon size={14} /> {label}
            </button>
          ))}
        </div>
        <label className="input-label" htmlFor="community-search-topic">Search topic</label>
        <label className="search-field community-topic-input">
          <Search size={16} />
          <input
            id="community-search-topic"
            maxLength={180}
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="For example, recycling collection or food banks"
          />
        </label>
        <ResourceSearch
          category="community"
          topic={topic}
          location={location}
          usage={usage}
          setUsage={setUsage}
          onFreeSearchLimit={onFreeSearchLimit}
          buttonLabel="Search this area"
          resultsHeading={`${topic || 'Local services'} in ${location.label}`}
        />
      </section>

      <div className="local-data-note">
        <MapPin size={17} />
        <div>
          <strong>Check service details before you go.</strong>
          <span>Search results are web pages, not verified live listings or distance-based directions. Confirm hours, locations, and eligibility with the original source.</span>
        </div>
      </div>
    </section>
  );
}

function SectionPage({ page, onBudget, search, setSearch }) {
  const [selectedGuide, setSelectedGuide] = useState(null);
  const Icon = page?.icon || Compass;
  return (
    <section className="section-page">
      <div className="section-hero">
        <div className="section-hero-copy"><div className="eyebrow"><span className="eyebrow-line" /> {page?.eyebrow}</div><h1>{page?.title}</h1><p>{page?.description}</p></div>
        <div className="section-hero-icon"><Icon size={48} strokeWidth={1.35} /></div>
      </div>
      <div className="section-toolbar">
        <div><span className="section-kicker">PRACTICAL STARTING POINTS</span><h2>Explore at your pace.</h2></div>
        <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search guides" aria-label="Search guides" /></label>
      </div>
      <div className="section-resource-grid">
        {page?.cards.filter((card) => `${card.title} ${card.detail}`.toLowerCase().includes(search.toLowerCase())).map(({ title, detail, icon: CardIcon, label }) => (
          <article className="section-resource-card" key={title}>
            <div className="resource-icon blue"><CardIcon size={19} /></div><span className="resource-category">{label}</span><h3>{title}</h3><p>{detail}</p>
            <button className="text-link" onClick={() => title.toLowerCase().includes('rent') ? onBudget() : setSelectedGuide({ title, detail })}>{title.toLowerCase().includes('rent') ? 'Open estimator' : 'Explore this guide'} <ArrowRight size={14} /></button>
          </article>
        ))}
        {page?.cards.filter((card) => `${card.title} ${card.detail}`.toLowerCase().includes(search.toLowerCase())).length === 0 && <div className="empty-search">No guides match that search. Try another word.</div>}
      </div>
      <div className="local-data-note"><MapPin size={17} /><div><strong>Want recommendations for your area?</strong><span>Location-based listings are not connected in this preview. Add a verified local resource source before relying on live information.</span></div></div>
      {selectedGuide && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedGuide(null); }}>
        <section className="budget-modal guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-title">
          <div className="modal-head"><div className="title-icon budget-icon"><BookOpen size={18} /></div><button className="icon-button" aria-label="Close guide" onClick={() => setSelectedGuide(null)}><X size={20} /></button></div>
          <span className="section-kicker">SETTLEUP STARTER GUIDE</span><h2 id="guide-title">{selectedGuide.title}</h2><p>{selectedGuide.detail}</p>
          <div className="guide-next-step"><strong>A practical next step</strong><span>Write down what you need to find out, then check with an official or trusted local organization for details that apply to your situation.</span></div>
          <button className="primary-button modal-done" onClick={() => setSelectedGuide(null)}>Got it <Check size={16} /></button>
        </section>
      </div>}
    </section>
  );
}

function AssistantPage({ onOpenChat, firstName }) {
  return (
    <section className="section-page assistant-page">
      <div className="section-hero">
        <div className="section-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR SETTLEUP GUIDE</div>
          <h1>Questions are a good place to start.</h1>
          <p>Get help finding your next step, understanding everyday terms, or making a settling-in checklist.</p>
        </div>
        <div className="section-hero-icon"><Sparkles size={48} strokeWidth={1.35} /></div>
      </div>
      <div className="assistant-intro-card">
        <div className="assistant-large-icon"><Sparkles size={24} /></div>
        <div>
          <span className="section-kicker">GENERAL GUIDANCE</span>
          <h2>What’s on your mind, {firstName}?</h2>
          <p>Hosted AI is not enabled yet. SettleUp handles your question to provide general guidance and does not save it or send it to an AI model. Choosing Find current sources sends the question and selected location to Brave Search; account details and saved chat are not sent. Search requests count toward your monthly limits.</p>
          <button className="primary-button" onClick={onOpenChat}>Start a conversation <ArrowRight size={16} /></button>
        </div>
      </div>
    </section>
  );
}

function PreferencesPage({
  nameDraft,
  hasUnsavedProfileName,
  setNameDraft,
  onSave,
  isSavingProfile,
  profileSaveMessage,
  profileSaveError,
  themeChoice,
  onThemeChange,
  onReplayTour,
  tourStorageError,
  locale,
  onLocaleChange,
  textSize,
  onTextSizeChange,
  reduceMotion,
  onReduceMotionChange,
  preferencesError,
}) {
  return <section className="section-page preferences-page">
    <div className="section-hero"><div className="section-hero-copy"><div className="eyebrow"><span className="eyebrow-line" /> YOUR EXPERIENCE</div><h1>Make SettleUp feel like yours.</h1><p>Keep your profile and starting location up to date as your plans change.</p></div><div className="section-hero-icon"><Settings size={46} strokeWidth={1.35} /></div></div>
    <div className="preferences-card"><div className="preferences-heading"><div className="title-icon budget-icon"><Settings size={18} /></div><div><h2>Profile name</h2><p>This name appears in your welcome message and profile.</p></div></div>
      <label className="input-label" htmlFor="profile-name">Your name</label>
      <div className="money-input"><input id="profile-name" maxLength={60} autoCapitalize="words" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} placeholder="Enter your name" aria-label="Your profile name" /></div>
      <button className="primary-button" disabled={!nameDraft.trim() || !hasUnsavedProfileName || isSavingProfile} onClick={onSave}>{isSavingProfile ? 'Saving…' : 'Save changes'} <Check size={16} /></button>
      {profileSaveMessage && <p className={`profile-save-message ${profileSaveError ? 'error' : ''}`} role={profileSaveError ? 'alert' : 'status'}>{profileSaveMessage}</p>}
    </div>
    <div className="preferences-card"><div className="preferences-heading"><div className="title-icon budget-icon"><Sun size={18} /></div><div><h2>Appearance</h2><p>Choose how SettleUp looks on this device.</p></div></div>
      <div className="theme-options" role="group" aria-label="Color theme">
        <button type="button" className={themeChoice === 'light' ? 'selected' : ''} aria-pressed={themeChoice === 'light'} onClick={() => onThemeChange('light')}><Sun size={16} /> Light</button>
        <button type="button" className={themeChoice === 'dark' ? 'selected' : ''} aria-pressed={themeChoice === 'dark'} onClick={() => onThemeChange('dark')}><Moon size={16} /> Dark</button>
        <button type="button" className={themeChoice === 'system' ? 'selected' : ''} aria-pressed={themeChoice === 'system'} onClick={() => onThemeChange('system')}><Monitor size={16} /> System</button>
      </div>
    </div>
    <div className="preferences-card">
      <div className="preferences-heading"><div className="title-icon budget-icon"><BookOpen size={18} /></div><div><h2>{translate(locale, 'preferences.language')}</h2><p>{translate(locale, 'preferences.languageBody')}</p></div></div>
      <label className="input-label" htmlFor="interface-language">{translate(locale, 'preferences.language')}</label>
      <select id="interface-language" value={locale} onChange={(event) => onLocaleChange(event.target.value)}>
        {SUPPORTED_LOCALES.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
      </select>
      <p className="move-planner-footnote">{translate(locale, 'planner.translationNote')}</p>
    </div>
    <div className="preferences-card">
      <div className="preferences-heading"><div className="title-icon budget-icon"><Settings size={18} /></div><div><h2>{translate(locale, 'preferences.accessibility')}</h2><p>Adjust readability and motion for this device.</p></div></div>
      <label className="input-label" htmlFor="interface-text-size">{translate(locale, 'preferences.textSize')}</label>
      <select id="interface-text-size" value={textSize} onChange={(event) => onTextSizeChange(event.target.value)}>
        <option value="normal">{translate(locale, 'preferences.normal')}</option>
        <option value="large">{translate(locale, 'preferences.large')}</option>
        <option value="larger">{translate(locale, 'preferences.larger')}</option>
      </select>
      <label className="accessibility-toggle">
        <input type="checkbox" checked={reduceMotion} onChange={(event) => onReduceMotionChange(event.target.checked)} />
        <span>{translate(locale, 'preferences.reduceMotion')}</span>
      </label>
      {preferencesError && <p className="profile-save-message error" role="alert">{preferencesError}</p>}
    </div>
    <div className="preferences-card"><div className="preferences-heading"><div className="title-icon budget-icon"><RefreshCw size={18} /></div><div><h2>App tour</h2><p>Want a refresher? Walk through the main parts of SettleUp again.</p></div></div>
      <button className="secondary-button tour-replay-button" onClick={onReplayTour}><RefreshCw size={15} /> Take the tour again</button>
      {tourStorageError && <p className="profile-save-message error" role="status">{tourStorageError}</p>}
    </div>
    <div className="local-data-note"><ShieldCheck size={17} /><div><strong>Your profile is connected.</strong><span>Your name is saved to your Firebase account and used the next time you sign in.</span></div></div>
  </section>;
}

function AppTour({ step, stepIndex, totalSteps, storageError, onBack, onNext, onSkip }) {
  const progress = ((stepIndex + 1) / totalSteps) * 100;
  return <div className="tour-backdrop" role="presentation">
    <section className="tour-dialog" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="tour-dialog-heading">
        <span className="section-kicker">A QUICK SETTLEUP TOUR</span>
        <button className="icon-button" aria-label="Skip tour" onClick={onSkip}><X size={18} /></button>
      </div>
      <div className="tour-progress-label">Step {stepIndex + 1} of {totalSteps}</div>
      <div className="tour-progress-track" role="progressbar" aria-valuemin={1} aria-valuemax={totalSteps} aria-valuenow={stepIndex + 1}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <h2 id="tour-title">{step.title}</h2>
      <p>{step.description}</p>
      {storageError && <p className="tour-storage-error" role="status">{storageError}</p>}
      <div className="tour-actions">
        <button className="secondary-button" disabled={stepIndex === 0} onClick={onBack}>Back</button>
        <button className="text-link tour-skip-button" onClick={onSkip}>Skip tour</button>
        <button className="primary-button" onClick={onNext}>{stepIndex === totalSteps - 1 ? 'Finish tour' : 'Next'} <ArrowRight size={15} /></button>
      </div>
    </section>
  </div>;
}

function BudgetModal({ rent, setRent, income, setIncome, share, currency, onClose }) {
  const shareLabel = share > 35 ? 'This may stretch your budget' : share > 0 ? 'A useful place to start' : 'Add your monthly income';
  const symbol = currencySymbol(currency);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-title">
      <div className="modal-head"><div className="title-icon budget-icon"><Wallet size={18} /></div><button className="icon-button" aria-label="Close estimator" onClick={onClose}><X size={20} /></button></div>
      <span className="section-kicker">A SIMPLE PLANNING TOOL</span><h2 id="budget-title">Estimate your rent share.</h2><p>Use your own rough numbers to explore a monthly rent target. This is only an estimate.</p>
      <label className="input-label" htmlFor="monthly-income">Monthly take-home income <span>Before rent and bills</span></label>
      <div className="money-input">{symbol && <b>{symbol}</b>}<input id="monthly-income" inputMode="decimal" type="number" min="0" value={income} onChange={(event) => setIncome(event.target.value)} /></div>
      <label className="input-label" htmlFor="monthly-rent">Estimated monthly rent <span>Rent only, before utilities</span></label>
      <div className="money-input">{symbol && <b>{symbol}</b>}<input id="monthly-rent" inputMode="decimal" type="number" min="0" value={rent} onChange={(event) => setRent(event.target.value)} /></div>
      <div className="estimate-result"><div className="estimate-result-top"><span>Your estimated rent share</span><strong>{share}%</strong></div><div className="budget-bar"><span style={{ width: `${Math.min(share, 100)}%` }} /></div><p>{shareLabel}. Many people use 30% as a rough reference, but what works varies by person and location.</p></div>
      <button className="primary-button modal-done" onClick={onClose}>Done <Check size={16} /></button>
      <div className="modal-footnote"><ShieldCheck size={14} /> Not financial advice. Include utilities and other costs in your full budget.</div>
    </section>
  </div>;
}

function PremiumPrompt({ usage, onClose }) {
  const searchLimit = usage?.limit || 20;
  return <div className="modal-backdrop premium-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="budget-modal premium-modal" role="dialog" aria-modal="true" aria-labelledby="premium-title">
      <div className="modal-head"><div className="title-icon budget-icon"><Sparkles size={18} /></div><button className="icon-button" aria-label="Close Premium information" onClick={onClose}><X size={20} /></button></div>
      <span className="section-kicker">SETTLEUP PREMIUM</span>
      <h2 id="premium-title">You’ve used this month’s free web searches.</h2>
      <p>Your general SettleUp guidance is still available. Premium plans are coming soon, but subscriptions and payments are not enabled yet.</p>
      <div className="estimate-result">
        <div className="estimate-result-top"><span>Free monthly searches</span><strong>{searchLimit}</strong></div>
        <p>Your free web-search allowance will be available again next month.</p>
      </div>
      <button className="primary-button modal-done" onClick={onClose}>Continue with general guidance</button>
      <div className="modal-footnote"><ShieldCheck size={14} /> No payment will be taken.</div>
    </section>
  </div>;
}

function AssistantPanel({
  messages,
  question,
  setQuestion,
  firstName,
  isSending,
  usage,
  onSend,
  onFindMoreSources,
  onConfirmWebSearch,
  onCancelWebSearch,
  onClose,
}) {
  return <div className="assistant-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="assistant-panel" role="dialog" aria-modal="true" aria-labelledby="assistant-title">
      <header className="assistant-header"><div className="assistant-header-mark"><Sparkles size={18} /></div><div><strong id="assistant-title">Your SettleUp guide</strong><span>General guidance · current sources on request</span></div><button className="icon-button" aria-label="Close guide" onClick={onClose}><X size={20} /></button></header>
      <div className="chat-content"><div className="chat-welcome"><div className="chat-sparkle"><Sparkles size={20} /></div><h2>Hi {firstName}, how can I help?</h2><p>Ask about settling into a new place, or pick a starting point below.</p></div>
        <div className="suggestion-chips"><button type="button" disabled={isSending} onClick={() => setQuestion('What should I budget for when renting?')}>Renting basics <ArrowUpRight size={13} /></button><button type="button" disabled={isSending} onClick={() => setQuestion('What should I do in my first week?')}>First-week checklist <ArrowUpRight size={13} /></button><button type="button" disabled={isSending} onClick={() => setQuestion('Where can I look for community support?')}>Finding support <ArrowUpRight size={13} /></button></div>
        {messages.map((message, index) => (
          <div key={message.id || `${message.question}-${index}`} className="chat-exchange">
            <div className="user-message">{message.question}</div>
            {(message.pending || message.answer || message.error || message.warning) && (
              <div className="guide-message">
                <Sparkles size={15} />
                <div className="guide-response">
                  {message.pending && <p className="guide-pending" role="status">{message.webSearchRequested ? 'Looking for current sources…' : 'Preparing a helpful starting point…'}</p>}
                  {message.answer && <p className="guide-answer">{message.answer}</p>}
                  {!message.pending && !message.warning && !message.webSearchRequested && (message.answer || message.needsWebSearch) && (
                    <div className="guide-more-info">
                      <p>Would you like more specific, up-to-date information?</p>
                      <button type="button" className="primary-button" disabled={isSending} onClick={() => onFindMoreSources(message.id, message.question, {
                        answer: message.answer || '',
                        localAiFailed: message.localAiFailed === true,
                      })}>
                        Find current sources <ArrowRight size={14} />
                      </button>
                    </div>
                  )}
                  {message.error && <p className="guide-error" role="alert">{message.error}</p>}
                  {message.warning && (
                    <div className="guide-warning" role="alert">
                      <p>{message.warning}</p>
                      <div>
                        <button type="button" className="primary-button" disabled={isSending} onClick={onConfirmWebSearch}>Continue with web search</button>
                        <button type="button" className="secondary-button" disabled={isSending} onClick={onCancelWebSearch}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {Array.isArray(message.sources) && message.sources.length > 0 && (
                    <div className="guide-sources">
                      <strong>Current web sources</strong>
                      <small className="source-list-note">Government domains appear first when available. This label is not independent verification; check important details with the original source.</small>
                      {message.sources.map((source) => (
                        <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                          <span>[{source.id}] {source.title}</span>
                          <small>{source.domain || 'Original source'}</small>
                          <SourcePageDate pageDate={source.pageDate} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={onSend}>
        <div className="chat-web-options">
          <small>{usage.searchConfigured
            ? `${usage.remaining} of ${usage.limit} free web searches remain this month.`
            : 'Current web sources are not configured yet.'}</small>
        </div>
        <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a question..." aria-label="Ask the SettleUp guide" />
        <button type="submit" aria-label={isSending ? 'Sending message' : 'Send message'} disabled={!question.trim() || isSending}><Send size={17} /></button>
        <small className="chat-privacy-note">General responses are handled locally. A web lookup sends your question and selected locations only after you choose “Find current sources.”</small>
      </form>
    </section>
  </div>;
}

export default App;
