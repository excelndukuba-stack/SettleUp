# SettleUp

SettleUp is a React + Vite prototype that helps travelers settle into new areas by planning a move and finding trusted starting resources.

## Run locally

1. Install Node.js (with npm).
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Run `npm run dev`.

Run the focused automated tests with `npm test`; run a production bundle check with `npm run build`.

The app and its local API bind to `127.0.0.1` only.

## Public pages and accounts

The public home, About, sign-up, and log-in pages use hash-based routes, which work with static hosting paths such as GitHub Pages. Email/password accounts use Firebase Authentication. To enable them:

1. Create a Firebase project and register a web app.
2. In Firebase Console, enable **Authentication → Email/Password** and **Google**. Select a support email for Google sign-in and add the development host (`localhost` or `127.0.0.1`) to authorized domains.
3. Add the Firebase web app values to `.env.local` using the `VITE_FIREBASE_*` names from `.env.example`, then restart the Vite server.

Firebase's web configuration is included in client-side code at build time; it is not a password or server secret. Do not put private service-account credentials in the frontend. The current app does not use a cloud database, and saved guide activity is kept in this browser under the signed-in user's local key.

GitHub Pages can serve the public frontend, but it cannot run the Express API, Ollama model, or resource-search endpoints. The signed-in app's live tools therefore need a separately hosted, reachable API before a GitHub Pages deployment can provide the full experience. Never publish `.env.local` or provider secrets.

## Downloads and deployment footprint

- **For development/builds:** Install Node.js with npm, then run `npm install` to download the JavaScript packages listed in `package.json`. These packages are bundled into the web build; end users of a hosted web app do not need Node.js or npm.
- **For local AI:** Install Ollama and download the configured model with `ollama pull qwen3:4b`. The model runs on this computer and is not included in the web build. It is a substantial separate download and needs local storage and memory.
- **Optional search configuration:** A Brave Search API key in `.env.local` enables web lookups when the user explicitly chooses **Find current sources**. This is configuration, not a software download; web requests require an internet connection and are subject to the provider's plan and limits.
- **At runtime:** General guidance is prepared locally. Current web results are requested only after the user asks for them, including when a local response cannot be prepared. Place lookup uses Photon, currency rates use Frankfurter, and the default map uses OpenFreeMap tiles/styles. The app is not fully offline.

### Web and mobile implications

The current guide expects Ollama on the same computer as the local Express API, which binds to `127.0.0.1`. This is a local-development setup, not a deployable online or mobile AI architecture. A hosted web app would need a reachable server-side API and a chosen hosted or separately managed inference service; provider credentials must remain on the server. A mobile app would need a backend for AI and other protected integrations, or a separately designed on-device model approach. Bundling a local model into a mobile app would add a large download and device resource requirements. Place search, rates, map tiles, and web resources also need internet access unless offline alternatives and data are deliberately added.

## Location-first start

On the home dashboard, users choose whether they are planning a move or have already moved, then choose a starting place and destination. The selected status changes a five-task checklist covering housing, documents, healthcare, transport, and local support. Users can mark tasks complete; progress is saved only in browser storage, separately for the signed-in account and selected route. SettleUp does not collect or store the documents themselves. Checklist links lead to the map, rent estimator, and planning sections; these are planning aids, not a verified directory or professional advice.

When both places are selected, the dashboard shows the monthly Housing rent amount in the selected destination currency and its equivalent in the starting location's currency when they differ. Both fields share the same rent value, so edits in either the converter or Housing planner stay in sync. The rate is the latest reference rate available from Frankfurter; it is not a real-time transaction quote.

## Housing and work planning

- **Housing:** The planner collects household type and size, desired bedrooms, optional features, monthly take-home income, and a target rent. The income comparison is a rough 30%-of-take-home reference, not a financial recommendation or a rental qualification rule. These preferences stay in app memory and are not included in outgoing search links.
- **Rental searches:** Start with general housing guidance; select **Find current sources** to search for listings and policies. Search terms include the selected location, bedroom count, and home features, but not income or household size. If no direct results are returned, SettleUp makes a government-focused follow-up; follow-up results are limited to recognized government-domain patterns. Listings are not independently verified. Check availability, landlords, and local rules before paying or signing.
- **Work:** Start with general career guidance; current job openings, local employment services, and worker-rights information are searched only after the user asks for current sources. Queries share the entered role/topic and selected location; employer, income, and account details are not included. If no direct results are returned, SettleUp tries recognized government-domain resources. Results can be incomplete or outdated; verify details with the source. SettleUp does not submit applications.
- **Local essentials:** Start with general guidance; choose **Find current sources** to search for groceries, pharmacies, health services, transit, libraries, or community services in the selected location. These are web pages, not verified live listings or distance-based directions. Only the topic and selected location are sent for web search.
- **Learning and destination knowledge:** Start with general guidance; choose **Find current sources** for current public transit, driver licensing, local laws, services, events, and other location-specific information. Source domains and links are displayed inside SettleUp; opening a source is optional. If no direct matches are returned, SettleUp tries relevant government-domain resources. Only the requested topic and selected location are sent for web search, and results remain in memory. Searches share the local monthly cap and warn before the threshold. Provider quotas or billing may apply to the API key. Results are not independently verified; confirm laws and public-service information with the relevant official authority.
- The prototype does not provide paid placement, endorsements, references, or a vouching service. Any future paid services would need to be optional, clearly priced, and transparent about what is actually verified.

## Free-mode integrations

- **Map:** MapLibre with OpenFreeMap's public style is the free default. An optional Google Maps JavaScript API provider can be enabled with `VITE_GOOGLE_MAPS_API_KEY` in `.env.local`; the user must select it in the map screen. Google Maps requires an API key and billing account, has monthly free quotas per SKU, and may charge for usage over those quotas. See [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/overview). Restrict the browser key to your app's HTTP referrers and the Maps JavaScript API, and set quotas and billing alerts. Browser keys are visible to users, so do not treat them as secrets. Map providers receive the user's IP address and visible map area.
- **Place search:** Photon public demo server, queried after the user types at least two characters. Requests are debounced, throttled, and cached; the demo is best-effort, may throttle requests, and is not an SLA-backed production service. Search text and rounded reverse-geocoding coordinates are sent to Photon.
- **Currency:** Country-to-currency mapping is bundled locally; no country lookup request is sent. Conversion rates come from Frankfurter's public API, which aggregates reference rates from central banks and official sources without an API key. Only the currency pair is sent; the entered amount is converted in the browser. Rates update periodically, not continuously, and card providers or exchanges may use a different rate or charge fees. If the service is unavailable, the app shows an error rather than an invented rate.
- **Current location:** Browser location permission is requested only after the user selects one-time location or live tracking. Coordinates are kept in memory, rounded before Photon reverse lookup, and cleared when tracking stops or the app closes. Place search continues to use Photon; Google Places is not enabled.
- **AI and in-app web search:** Ollama running on this computer provides the first response for guide and search questions. For queries that need current or location-specific details, SettleUp shows general guidance and asks before sending a web lookup; no web query is made until the user chooses **Find current sources**. The app avoids showing generated venue names or other unsupported local facts in that guidance. Install Ollama and run `ollama pull qwen3:4b`; local responses can take a few minutes. Web searches share the `FREE_MONTHLY_SEARCH_LIMIT` counter (default 20) and warn before the threshold. Place lookup uses Photon and does not use the web-search counter. Check the provider's current plans and terms before configuring a key.
- **Privacy:** Chat activity is memory-only unless the user chooses “Save on this device” when ending a session. Saved chat is unencrypted browser storage; users can delete it in Preferences.
- **Preferences and onboarding:** Profile names are stored in Firebase Authentication. Theme choice and tour completion are saved in browser storage; the tour appears once per account in each browser and can be replayed from Preferences.
- **Usage:** Free mode has a local monthly web-search cap (`FREE_MONTHLY_SEARCH_LIMIT`, default 20), warns before the cap, and blocks searches at the cap. Reaching the cap opens a Premium information prompt; general guidance remains available. Premium is not purchasable yet—no checkout, subscription, or paid API is configured.

Public map/search services can change or impose limits. Review their current terms before publishing or increasing usage. Do not enter sensitive personal details into web search.
