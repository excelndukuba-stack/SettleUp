# SettleUp

SettleUp is a React + Vite prototype that helps travelers settle into new areas by planning a move and finding trusted starting resources.

## Run locally

1. Install Node.js (with npm).
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Run `npm run dev`.

Run the focused automated tests with `npm test`; run a production bundle check with `npm run build`.

During local development, the Vite app and API bind to `127.0.0.1`. The production container binds to Cloud Run's `PORT` on `0.0.0.0`.

## Public pages and accounts

The public home, About, sign-up, and log-in pages use hash-based routes, which work with static hosting paths such as GitHub Pages. Email/password accounts use Firebase Authentication. To enable them:

1. Create a Firebase project and register a web app.
2. In Firebase Console, enable **Authentication → Email/Password** and **Google**. Select a support email for Google sign-in and add the development host (`localhost` or `127.0.0.1`) to authorized domains.
3. Add the Firebase web app values to `.env.local` using the `VITE_FIREBASE_*` names from `.env.example`, then restart the Vite server.

Firebase's web configuration is included in client-side code at build time; it is not a password or server secret. Do not put private service-account credentials in the frontend. The current app does not store guide activity in a cloud database. In production, API requests are designed to require a verified Firebase ID token and Firebase App Check token; the local loopback development server deliberately bypasses those checks.

The [GitHub Pages workflow](.github/workflows/pages.yml) publishes a public frontend preview at [https://excelndukuba-stack.github.io/SettleUp/](https://excelndukuba-stack.github.io/SettleUp/) after a successful run on `main`. It does not publish `.env.local` or provider credentials. This preview cannot run the Express API or Ollama model; Firebase sign-in is also unconfigured in the workflow. Use it to test the public pages and layout only. The signed-in app's live tools need a separately hosted, secured API before they can be tested online.

## Install SettleUp

The HTTPS preview can be installed from the browser using **Install app** or the browser's **Add to Home Screen** option. On iPhone or iPad, use Safari's **Share → Add to Home Screen**. The PWA caches its core static app files for quicker launch and automatic updates; the map renderer is loaded only when the map is opened and is not included in the offline cache. Sign-in, AI, search, maps, and other live tools require an internet connection and a hosted backend where applicable. No AI model is downloaded to the device.

## User feedback

Feedback collection is not enabled yet because the public preview has no secure submission backend. The planned default is anonymous feedback with optional contact details only by explicit choice. Search/chat history will not be attached automatically, and suggestions will be reviewed by people and shipped through tested releases—not applied directly to code or model behavior.

## Secure hosting path (configuration prepared, not deployed)

The recommended first public beta keeps the current same-origin API design: Firebase Hosting serves the Vite/PWA frontend and rewrites `/api/**` to a Cloud Run Express service. Firebase Authentication identifies users; Firebase App Check makes it harder for non-app clients to abuse the API; Firestore stores only a hashed account key and the current month's search count. The API does not persist prompts, locations, or search text. The Pages preview above is still frontend-only and is not the production backend.

The repository now includes a Cloud Run `Dockerfile`, Firebase Hosting rewrite/security-header configuration, deny-by-default Firestore rules, server-side Firebase ID-token and App Check verification restricted to the configured Firebase app, and atomic per-account and project-wide Firestore quota reservations. Quota is reserved before each billable Brave request, including an official-source fallback; failed requests still count because a provider may have billed them. The production project-wide cap defaults to zero, keeping paid search disabled until an approved budget is configured. Only `/api/health` is public, and it returns a minimal health response. The production server fails to start if Firebase project/app identity or Application Default Credentials are missing. It does not silently fall back to local auth or a shared disk quota.

The project-wide counter is a conservative hard stop for a small pilot, not a high-throughput global rate limiter; load-test and redesign/shard it before scaling traffic.

`npm audit --omit=dev` reports no production dependency vulnerabilities after pinning patched transitive Firebase/gRPC and WebSocket packages. The full audit still reports four moderate advisories in the development-only PWA/Workbox build chain (`glob`/`minimatch`); the suggested automatic fix would downgrade the PWA plugin, so it was not applied. Review that build-tool chain before treating the CI builder as production-hardened.

**Important: no cloud project or production resources have been created.** The Hosting rewrite currently names Cloud Run region `us-central1` as a provisional configuration. Pick the Cloud Run and Firestore data regions before provisioning; Firestore's location cannot be changed later. Do not deploy the example config unchanged if that region is unsuitable for users, residency needs, or latency.

### Production configuration and launch gates

1. Create/select a Firebase/Google Cloud project; choose the Firestore location deliberately; enable Firebase Authentication (email/password and Google), App Check (reCAPTCHA v3), Firestore, Cloud Run, Secret Manager, and billing alerts.
2. Register the Firebase web app, add the production and staging domains to Firebase Authentication and App Check, and configure the public `VITE_FIREBASE_*` values plus `VITE_FIREBASE_APPCHECK_SITE_KEY` as frontend build variables. Set the matching server-side `FIREBASE_PROJECT_ID` and `FIREBASE_APP_ID` for verification. Browser values are public configuration, not secrets.
3. Deploy the API container to Cloud Run with `NODE_ENV=production`, the selected Firebase project ID, and a dedicated runtime service account. Use Application Default Credentials; do not create or upload a service-account JSON key. Grant only the Firestore access and Secret Manager access the service needs. Keep `BRAVE_SEARCH_API_KEY` in Secret Manager, never in Vite variables, GitHub Pages, or the container image. Leave web search disabled (`PROJECT_MONTHLY_SEARCH_LIMIT=0`) until the key, provider plan, and project-wide budget are verified; then set both per-user and project-wide caps deliberately.
4. Deploy `firestore.rules`; client SDK reads and writes are denied. Firestore Admin SDK requests from the API bypass rules and are protected by the service account's IAM role. The API stores a SHA-256 hash of the Firebase UID and only the current month and search count—no query, location, email, or chat history.
5. Build the frontend with the production Firebase settings, then deploy `firebase.json` Hosting configuration. Firebase Hosting's Cloud Run rewrite needs an invokable service; direct API calls are still rejected without both a valid, non-revoked Firebase ID token and a valid App Check token. Keep the health response minimal and use Cloud Run instance limits, budget alerts, and monitoring to bound operational costs.
6. Stage with test accounts and verify signup/sign-in, token expiry, App Check rejection, atomic concurrent per-user/project quota limits, provider failures, and logout. Review logs, limit their retention, and confirm prompts, tokens, and API keys are not recorded. Infrastructure may still record request metadata such as IP, time, and endpoint; disclose the applicable Firebase/Google Cloud processing and retention in the privacy notice. Publish that notice and a support contact before inviting real users.

Hosted AI is intentionally **not enabled** in production. Local Ollama is only the development default. For the first online beta, users can use general/static guidance and explicitly opt in to current web search; no prompt is silently sent to a hosted model. Before enabling hosted AI, choose a provider/model and region, inspect its current data-use and retention terms, disclose that prompts and selected locations leave the device, obtain consent, and set a per-user and project-wide cost limit. Vertex AI is a reasonable provider to evaluate because it can use the Cloud Run service identity instead of another long-lived API key, but it still receives user data and is not automatically private or free.

Brave, Photon, Frankfurter, and map services each have their own terms, quotas, and availability limits. Confirm current pricing and production-use terms directly before increasing traffic. Search remains opt-in; the UI excludes account details and private profile fields from search queries. No billing/subscription feature is enabled.

## Downloads and deployment footprint

- **For development/builds:** Install Node.js with npm, then run `npm install` to download the JavaScript packages listed in `package.json`. These packages are bundled into the web build; end users of a hosted web app do not need Node.js or npm.
- **For local AI:** Install Ollama and download the configured model with `ollama pull qwen3:4b`. The model runs on this computer and is not included in the web build. It is a substantial separate download and needs local storage and memory.
- **Optional search configuration:** A Brave Search API key in `.env.local` enables web lookups when the user explicitly chooses **Find current sources**. This is configuration, not a software download; web requests require an internet connection and are subject to the provider's plan and limits.
- **At runtime:** General guidance is prepared locally. Current web results are requested only after the user asks for them, including when a local response cannot be prepared. Place lookup uses Photon, currency rates use Frankfurter, and the default map uses OpenFreeMap tiles/styles. The app is not fully offline.

### Web and mobile implications

The current guide expects Ollama on the same computer as the local Express API, which binds to `127.0.0.1`. This is a local-development setup, not a deployable online or mobile AI architecture. A hosted web app would need a reachable server-side API and a chosen hosted or separately managed inference service; provider credentials must remain on the server. A mobile app would need a backend for AI and other protected integrations, or a separately designed on-device model approach. Bundling a local model into a mobile app would add a large download and device resource requirements. Place search, rates, map tiles, and web resources also need internet access unless offline alternatives and data are deliberately added.

## Location-first start

On the home dashboard, users choose whether they are planning a move or have already moved, then choose a starting place and destination. The selected status changes a seven-task checklist arranged into before-moving, first-30-day, and day-31-to-90 phases. The checklist is also available from the **Move checklist** menu section, and the **Move planner** adds optional dates for each task. Users can mark tasks complete; progress and dates are saved only in browser storage, separately for the signed-in account and selected route. SettleUp does not collect or store the documents themselves. Checklist links lead to the map, rent estimator, and planning sections; these are planning aids, not a verified directory or professional advice.

The **Move planner** also includes a personal monthly and one-time budget worksheet, a route-specific source notebook, and a plain-text plan download. Budget figures are only arithmetic on the values a user enters; SettleUp does not look up or claim local costs. Source links must use HTTPS. Users classify links themselves and can mark the date they personally reviewed them; SettleUp does not validate the classification or freshness. Plan data stays in local browser storage and is not encrypted. Downloaded plans stay on the user's device unless they choose to share them.

When both places are selected, the dashboard shows the monthly Housing rent amount in the selected destination currency and its equivalent in the starting location's currency when they differ. Both fields share the same rent value, so edits in either the converter or Housing planner stay in sync. The rate is the latest reference rate available from Frankfurter; it is not a real-time transaction quote.

## Housing and work planning

- **Housing:** The planner collects household type and size, desired bedrooms, optional features, monthly take-home income, and a target rent. The income comparison is a rough 30%-of-take-home reference, not a financial recommendation or a rental qualification rule. These preferences stay in app memory and are not included in outgoing search links.
- **Rental searches:** Start with general housing guidance; select **Find current sources** to search for listings and policies. Search terms include the selected location, bedroom count, and home features, but not income or household size. If no direct results are returned, SettleUp makes a government-focused follow-up; follow-up results are limited to recognized government-domain patterns. Listings are not independently verified. Check availability, landlords, and local rules before paying or signing.
- **Work:** Start with general career guidance; current job openings, local employment services, and worker-rights information are searched only after the user asks for current sources. Queries share the entered role/topic and selected location; employer, income, and account details are not included. If no direct results are returned, SettleUp tries recognized government-domain resources. Results can be incomplete or outdated; verify details with the source. SettleUp does not submit applications.
- **Local essentials:** Start with general guidance; choose **Find current sources** to search for groceries, pharmacies, health services, transit, libraries, or community services in the selected location. These are web pages, not verified live listings or distance-based directions. Only the topic and selected location are sent for web search.
- **Learning and destination knowledge:** Start with general guidance; choose **Find current sources** for current public transit, driver licensing, local laws, services, events, and other location-specific information. Source domains and links are displayed inside SettleUp; opening a source is optional. If no direct matches are returned, SettleUp tries relevant government-domain resources. Only the requested topic and selected location are sent for web search, and results remain in memory. Search warns before the threshold; local development uses a shared local counter, while production uses an atomic per-account monthly quota. A fallback provider request also counts toward that quota. Provider quotas or billing may apply to the API key. Results are not independently verified; confirm laws and public-service information with the relevant official authority.
- **Source dates:** Search results display the page date supplied by Brave when available. If the provider omits it or returns an invalid date, the app says so rather than presenting the lookup time as a publication date.
- The prototype does not provide paid placement, endorsements, references, or a vouching service. Any future paid services would need to be optional, clearly priced, and transparent about what is actually verified.

## Free-mode integrations

- **Map:** MapLibre with OpenFreeMap's public style is the free default. An optional Google Maps JavaScript API provider can be enabled with `VITE_GOOGLE_MAPS_API_KEY` in `.env.local`; the user must select it in the map screen. Google Maps requires an API key and billing account, has monthly free quotas per SKU, and may charge for usage over those quotas. See [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/overview). Restrict the browser key to your app's HTTP referrers and the Maps JavaScript API, and set quotas and billing alerts. Browser keys are visible to users, so do not treat them as secrets. Map providers receive the user's IP address and visible map area.
- **Place search:** Photon public demo server, queried after the user types at least two characters. Requests are debounced, throttled, and cached; the demo is best-effort, may throttle requests, and is not an SLA-backed production service. Search text and rounded reverse-geocoding coordinates are sent to Photon.
- **Currency:** Country-to-currency mapping is bundled locally; no country lookup request is sent. Conversion rates come from Frankfurter's public API, which aggregates reference rates from central banks and official sources without an API key. Only the currency pair is sent; the entered amount is converted in the browser. Rates update periodically, not continuously, and card providers or exchanges may use a different rate or charge fees. If the service is unavailable, the app shows an error rather than an invented rate.
- **Current location:** Browser location permission is requested only after the user selects one-time location or live tracking. Coordinates are kept in memory, rounded before Photon reverse lookup, and cleared when tracking stops or the app closes. Place search continues to use Photon; Google Places is not enabled.
- **AI and in-app web search:** In local development, Ollama running on this computer provides the first response for guide and search questions. Hosted AI is disabled by default; production does not silently contact Ollama or another model. For queries that need current or location-specific details, SettleUp shows general guidance and asks before sending a web lookup; no web query is made until the user chooses **Find current sources**. The app avoids showing generated venue names or other unsupported local facts in that guidance. Install Ollama and run `ollama pull qwen3:4b`; local responses can take a few minutes. Web searches use `FREE_MONTHLY_SEARCH_LIMIT` (default 20) and warn before the threshold. Local development uses one shared counter; production enforces the limit per signed-in account in Firestore. Place lookup uses Photon and does not use the web-search counter. Check the provider's current plans and terms before configuring a key.
- **Privacy:** Chat activity is memory-only unless the user chooses “Save on this device” when ending a session. Saved chat is unencrypted browser storage; users can delete it in Preferences.
- **Preferences and onboarding:** Profile names are stored in Firebase Authentication. Theme choice, interface language, text/interface size, reduced-motion preference, and tour completion are saved in browser storage. English, Spanish, and Igbo translations are currently available for the planner, selected controls, and navigation; other sections remain in English. These are convenience translations, not official translations. Legal, immigration, and government-source content remains in its original language and should be checked with the source.
- **Usage:** Local development has a shared local monthly web-search cap; production uses atomic per-account and project-wide caps. Per-user limits default to 20; the project-wide hard cap defaults to 0, disabling production web search until an approved monthly budget is configured. Limits warn before the threshold and block further provider requests at the cap. Reaching a per-user cap opens a Premium information prompt; general guidance remains available. Premium is not purchasable yet—no checkout, subscription, or paid API is configured.

Premium remains deferred until the real provider cost per user is measured and pricing is chosen. Do not promise an unlimited tier or treat one app lookup as exactly one billed search request.

Public map/search services can change or impose limits. Review their current terms before publishing or increasing usage. Do not enter sensitive personal details into web search.
