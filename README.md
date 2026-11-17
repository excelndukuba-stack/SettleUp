# SettleUp

SettleUp is a React + Vite prototype for helping people plan a move and find trusted starting resources.

## Run locally

1. Install Node.js (with npm).
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Run `npm run dev`.

The app and its local API bind to `127.0.0.1` only.

## Downloads and deployment footprint

- **For development/builds:** Install Node.js with npm, then run `npm install` to download the JavaScript packages listed in `package.json`. These packages are bundled into the web build; end users of a hosted web app do not need Node.js or npm.
- **For the AI guide:** Install Ollama and download the configured model with `ollama pull qwen3:4b`. The model runs on this computer and is not included in the web build. It is a substantial separate download and needs local storage and memory. Without Ollama and the model, the rest of the app can run, but guide answers will report that local AI is unavailable.
- **Optional search configuration:** A Brave Search API key in `.env.local` enables in-app search. This is configuration, not a software download; requests still require an internet connection and are subject to the provider's plan and limits.
- **At runtime:** Place search uses Photon, currency rates use Frankfurter, the default map uses OpenFreeMap tiles/styles, and resource searches use Brave when configured. These services are contacted over the internet; the app is not fully offline.

### Web and mobile implications

The current guide expects Ollama on the same computer as the local Express API, which binds to `127.0.0.1`. This is a local-development setup, not a deployable online or mobile AI architecture. A hosted web app would need a reachable server-side API and a chosen hosted or separately managed inference service; provider credentials must remain on the server. A mobile app would need a backend for AI and other protected integrations, or a separately designed on-device model approach. Bundling a local model into a mobile app would add a large download and device resource requirements. Place search, rates, map tiles, and web resources also need internet access unless offline alternatives and data are deliberately added.

## Location-first start

On the home dashboard, users choose whether they are planning a move or have already moved, then choose a starting place and destination. The selected status changes the checklist and starter resources. Selecting a destination updates the map focus and local currency. Checklist links lead to the map, rent estimator, and local-essentials page; these are planning aids, not a verified directory or professional advice.

When both places are selected, the dashboard shows the monthly Housing rent amount in the selected destination currency and its equivalent in the starting location's currency when they differ. Both fields share the same rent value, so edits in either the converter or Housing planner stay in sync. The rate is the latest reference rate available from Frankfurter; it is not a real-time transaction quote.

## Housing and work planning

- **Housing:** The planner collects household type and size, desired bedrooms, optional features, monthly take-home income, and a target rent. The income comparison is a rough 30%-of-take-home reference, not a financial recommendation or a rental qualification rule. These preferences stay in app memory and are not included in outgoing search links.
- **Rental searches:** SettleUp displays rental and housing search results in the app, including a source domain and link to the original page. Search queries include the selected location, bedroom count, and home features, but not income or household size. If no direct results are returned, SettleUp makes a government-focused search for housing policies, tenant rights, rental assistance, and related housing/tax information; fallback results are limited to recognized government-domain patterns. Search results and listings are not independently verified. Check availability, landlords, and local rules before paying or signing.
- **Work:** Users choose whether they currently have a job. Those who are working can search in-app for similar openings and employers; those who are looking can search for employment services and newcomer career support. Job searches share the entered role and selected location; support searches share a general topic and location. No employer, income, or account details are included. If no direct results are returned, SettleUp tries recognized government-domain resources on employment services, worker rights, eligibility, and taxes. Results can be incomplete or outdated; verify details with the source. SettleUp does not submit applications.
- **Local essentials:** Search for groceries, pharmacies, health services, transit, libraries, and community support in the selected location. Results are displayed in SettleUp with source links, but are web pages rather than verified live listings or distance-based directions. Only the topic and selected location are sent to Brave; results may be incomplete or outdated.
- **Learning and destination knowledge:** The Learning section searches public transit, driver licensing, local rules, everyday services, and places or experiences using the configured Brave Search API. Summaries, source domains, and links are displayed inside SettleUp; opening a source is optional. If no direct matches are returned, SettleUp tries relevant government-domain resources. Only the requested topic and selected location are sent to Brave, and results remain in memory. Configure `BRAVE_SEARCH_API_KEY` in `.env.local`; searches share the local monthly cap, warn before the threshold, and never use a paid fallback. A government-focused follow-up may run when the first search has no results; provider quotas or billing may apply, so review the provider's current plans and usage settings. Results are not independently verified. For laws, licensing, transport rules, and public services, confirm details with the relevant official authority; this is not legal advice or a verified local guide.
- The prototype does not provide paid placement, endorsements, references, or a vouching service. Any future paid services would need to be optional, clearly priced, and transparent about what is actually verified.

## Free-mode integrations

- **Map:** MapLibre with OpenFreeMap's public style is the free default. An optional Google Maps JavaScript API provider can be enabled with `VITE_GOOGLE_MAPS_API_KEY` in `.env.local`; the user must select it in the map screen. Google Maps requires an API key and billing account, has monthly free quotas per SKU, and may charge for usage over those quotas. See [Google Maps Platform pricing](https://developers.google.com/maps/billing-and-pricing/overview). Restrict the browser key to your app's HTTP referrers and the Maps JavaScript API, and set quotas and billing alerts. Browser keys are visible to users, so do not treat them as secrets. Map providers receive the user's IP address and visible map area.
- **Place search:** Photon public demo server, queried after the user types at least two characters. Requests are debounced, throttled, and cached; the demo is best-effort, may throttle requests, and is not an SLA-backed production service. Search text and rounded reverse-geocoding coordinates are sent to Photon.
- **Currency:** Country-to-currency mapping is bundled locally; no country lookup request is sent. Conversion rates come from Frankfurter's public API, which aggregates reference rates from central banks and official sources without an API key. Only the currency pair is sent; the entered amount is converted in the browser. Rates update periodically, not continuously, and card providers or exchanges may use a different rate or charge fees. If the service is unavailable, the app shows an error rather than an invented rate.
- **Current location:** Browser location permission is requested only after the user selects one-time location or live tracking. Coordinates are kept in memory, rounded before Photon reverse lookup, and cleared when tracking stops or the app closes. Place search continues to use Photon; Google Places is not enabled.
- **AI and in-app web search:** To avoid per-use model fees, the guide uses an Ollama model running on this computer. Install Ollama and run `ollama pull qwen3:4b`. Housing, Work, Local Essentials, Learning, and optional guide web searches use Brave Search. Add a Brave Search API key to `.env.local`; searches count against `FREE_MONTHLY_SEARCH_LIMIT` (default 20), warn before the threshold, and have no paid fallback. A no-results government follow-up can make a second provider request within one app search, and the provider may count it separately. Check the provider's current plans and terms before configuring a key.
- **Privacy:** Chat activity is memory-only unless the user chooses “Save on this device” when ending a session. Saved chat is unencrypted browser storage; users can delete it in Preferences.
- **Usage:** Free mode has a local monthly web-search cap (`FREE_MONTHLY_SEARCH_LIMIT`, default 20), warns before the cap, and blocks searches at the cap. Premium is a non-billable placeholder; no checkout, subscription, or paid API is configured.

Public map/search services can change or impose limits. Review their current terms before publishing or increasing usage. Do not enter sensitive personal details into web search.
