# ReStockly: architecture analysis

A file-by-file guide to how the project is built: which technology does what, where each feature lives in the code, and how the pieces connect. Every path below is a clickable link to the file (and, where useful, the exact line).

> **Naming:** the app is **ReStockly, the smart stock assistant** ([index.html](index.html), [Sidebar.jsx](src/components/Sidebar.jsx), [package.json](package.json)). Older docs and some file names still say **StAnD** or **StockSense**. These are earlier names for the same project.

For the design rationale and model assumptions, see the companion [ARCHITECTURE.md](ARCHITECTURE.md). For setup commands, see the [README.md](README.md).

---

## 1. What the system does, in one paragraph

ReStockly is a stock-ordering assistant for store staff. An **offline Python pipeline** cleans three years of FMCG sales data, trains an **XGBoost** forecaster and exports the model and forecasts as static JSON. In the **React browser app**, a **Web Worker** uses those files to estimate stock-out risk for 270 product–region–channel series and recommend order quantities. Staff approve, change or reject each order, and every decision is logged locally. A **disaster-preparedness** mode reshapes the forecast for a cyclone. A separate **sample storefront** shows the same ideas in a simple shop UI, with a **Decision Centre** and an AI assistant, **Shelf Buddy**. Two small **server-side endpoints** in the Vite server keep the Gemini and OpenWeather API keys out of the browser. A **month calendar** marks refill (order-by) dates and holidays. A **GitHub Actions** job retrains the model every week, and a new model is only promoted after it passes quality gates and a human reviews it.

---

## 2. Tech stack

| Layer | Technology | Where it's used | Why |
|---|---|---|---|
| UI framework | **React 19** (`react`, `react-dom`) | All of [src/](src/), entry at [src/main.jsx](src/main.jsx) | Component-based UI and hooks for state |
| Build tool and dev server | **Vite 6** + `@vitejs/plugin-react` | [vite.config.js](vite.config.js), [package.json](package.json) | Fast hot reload. Its server also hosts the two API endpoints |
| Language (frontend) | JavaScript (ES modules), JSX | [src/](src/) | — |
| Styling | Plain **CSS** with CSS custom properties (design tokens) | [src/styles/app.css](src/styles/app.css), [src/views/advisor.css](src/views/advisor.css) | No CSS framework, so the bundle stays small |
| Fonts | Google Fonts (Outfit, Figtree) | [index.html](index.html) | — |
| Charts | **Hand-written SVG** in React (no chart library) | [SalesBarChart.jsx](src/components/SalesBarChart.jsx), [ForecastCharts.jsx](src/components/ForecastCharts.jsx) | Full control and no extra dependency |
| Icons | Inline SVG icon set | [Icon.jsx](src/components/Icon.jsx) | — |
| Background compute | **Web Worker** (module worker) | [advisorWorker.js](src/engine/advisorWorker.js), started in [AdvisorView.jsx:140](src/views/AdvisorView.jsx#L140) | Keeps risk simulation and tree inference off the UI thread |
| In-browser ML inference | Custom **XGBoost tree evaluator** in JS | [advisorTrees.js](src/engine/advisorTrees.js) | Runs the trained model in the browser with no ML library |
| Server-side API | **Vite middleware** (Node.js `fetch`) | [vite.config.js](vite.config.js), [weatherMiddleware.js](src/services/weatherMiddleware.js) | Keeps API keys on the server |
| Generative AI | **Google Gemini API** (`generateContent`) | [vite.config.js:9](vite.config.js#L9) → client [shelfBuddy.js](src/services/shelfBuddy.js) | Powers Shelf Buddy |
| Weather data | **OpenWeather API** (Geocoding, One Call 3.0, 2.5 Forecast) | [weatherMiddleware.js](src/services/weatherMiddleware.js) | Live weather alerts for the cyclone mode |
| Browser storage | `localStorage` | Audit log in [AdvisorView.jsx:6](src/views/AdvisorView.jsx#L6) | Decisions persist with no backend |
| Data processing | **Python 3**, **pandas**, **NumPy** | [enrich_fmcg.py](enrich_fmcg.py), [build_advisor_data.py](build_advisor_data.py) | Cleaning, feature building, packaging |
| Machine learning | **XGBoost** (`xgboost-cpu`), **scikit-learn** | [xgboost_hybrid.py](xgboost_hybrid.py), [requirements.txt](requirements.txt) | Gradient-boosted sales forecaster |
| Experimentation | **Jupyter Notebook** | [StockSense_XGBoost_Hybrid.ipynb](StockSense_XGBoost_Hybrid.ipynb) | Model exploration |
| Testing | **Node.js built-in test runner** (`node:test`, `node:assert`) | [tests/](tests/) | No test framework dependency |
| CI / scheduled retraining | **GitHub Actions** (cron + manual trigger) | [.github/workflows/weekly-training.yml](.github/workflows/weekly-training.yml), [scheduled_training.py](scheduled_training.py) | Retrains weekly and stages a candidate model behind quality gates |
| Version control | Git + GitHub | — | Model promotion happens through a pull request |

**Runtime dependencies in the browser: only `react` and `react-dom`.** Everything else (charts, the calendar, ML inference, Markdown rendering, CSV export) is written in this repo.

---

## 3. High-level architecture

![System architecture](docs/diagrams/system-architecture.png)

<details>
<summary>Mermaid source for this diagram (editable)</summary>

```mermaid
flowchart TB
  subgraph Offline["Offline - Python"]
    SRC["FMCG_2022_2024.csv<br>190,757 rows"]
    ENR["enrich_fmcg.py<br>clean + validate"]
    SD["stocksense_data<br>sales, inventory, calendar, backtest"]
    XGB["xgboost_hybrid.py<br>train + evaluate"]
    XR["xgboost_results<br>model, metrics, forecasts"]
    BAD["build_advisor_data.py<br>package for browser"]
    PUB["public/data<br>advisor.json, advisor-replay.json, advisor-trees.json"]
    SRC --> ENR
    ENR --> SD
    SD --> XGB
    XGB --> XR
    XR --> BAD
    SD --> BAD
    BAD --> PUB
  end

  subgraph CI["GitHub Actions - every Monday 07:00 IST"]
    GHA["weekly-training.yml<br>cron + manual run"]
    STG["scheduled_training.py<br>clean, train, quality gates"]
    ART["Candidate artifact<br>data + model + public/data"]
    GHA --> STG
    STG -->|passes gates| ART
  end

  subgraph Server["Vite server - Node"]
    SB["POST /api/shelf-buddy"]
    WA["GET /api/weather-alerts"]
  end

  subgraph Browser["Browser - React 19"]
    APP["App.jsx<br>view router + state"]
    OV["OverviewView<br>start page"]
    CAL["CalendarView"]
    MC["MonthCalendar<br>refill dates + holidays"]
    SHOP["Other storefront views<br>stock, order, risk, offers"]
    ADV["AdvisorView"]
    CYC["CyclonePanel"]
    DC["DecisionCentre"]
    FC["forecast.js<br>shop forecaster"]
    WK["advisorWorker.js<br>advisor, cyclone, trees"]
    SBC["shelfBuddy.js"]
    LS[("localStorage<br>audit log")]
    APP -->|opens first| OV
    APP --> CAL
    APP --> SHOP
    APP --> ADV
    APP --> DC
    OV -->|compact card| MC
    CAL -->|full calendar| MC
    MC -.->|click card| CAL
    FC -->|run-out dates| MC
    FC --> DC
    ADV --> CYC
    ADV -->|postMessage| WK
    WK -->|results| ADV
    DC --> SBC
    ADV --> LS
  end

  GEM["Google Gemini"]
  OW["OpenWeather"]
  PUB -->|fetch| WK
  SRC -.->|same CSV| STG
  ART -.->|human review + PR| PUB
  SBC -->|POST| SB
  CYC -->|GET| WA
  SB -->|API key stays on server| GEM
  WA -->|API key stays on server| OW
```
</details>

The system has **five parts**:

1. **Offline ML pipeline** (Python): raw CSV to trained model to static JSON.
2. **Weekly retraining** (GitHub Actions): reruns the pipeline every Monday and stages a candidate model behind quality gates.
3. **Storefront** (React, synthetic shop data): **the start page (Overview)**, stock, orders, offers and the calendar, with the Decision Centre and Shelf Buddy.
4. **ReStockly advisor** (React + Web Worker): the screen driven by the trained model.
5. **Disaster preparedness** (cyclone scenario): changes the advisor's forecast and adds live weather.

**Sidebar layout** ([Sidebar.jsx](src/components/Sidebar.jsx), `NAV_GROUPS`):

| Group | Screens |
|---|---|
| Storefront | Overview *(opens first)*, My stock, What to order, Run-out risk |
| Merchandising | Offers & margins, New products |
| Planning & AI | ReStockly advisor, Disaster preparedness, Demand forecast, Calendar, Decisions & history |
| — | Settings |

---

## 4. Repository map: which file does what

### 4.1 Offline data and ML pipeline (Python)

| File | Role | Key details |
|---|---|---|
| [FMCG_2022_2024.csv](FMCG_2022_2024.csv) | Raw source data | Synthetic FMCG daily sales, 2022-01-21 to 2024-12-31 |
| [enrich_fmcg.py](enrich_fmcg.py) | **Step 1: cleaning and validation** | `clean_source()` rejects invalid rows (negative stock, receipts or sales). `make_backtest()` builds evaluation windows. `holidays()` and `easter()` build the Polish holiday calendar |
| [stocksense_data/](stocksense_data/) | Cleaned output | `sales.csv`, `inventory.csv`, `calendar.csv`, `backtest.csv`, `rejected_rows.csv` (3 rows), `data_quality.json` |
| [xgboost_hybrid.py](xgboost_hybrid.py) | **Step 2: training and evaluation** | `make_examples()` ([L43](xgboost_hybrid.py#L43)) builds 38 lag, rolling, calendar and category features over a 7-day horizon. The model is defined at [L129](xgboost_hybrid.py#L129) |
| [StockSense_XGBoost_Hybrid.ipynb](StockSense_XGBoost_Hybrid.ipynb) | Notebook version | Exploration and charts |
| [xgboost_results/](xgboost_results/) | Model artifacts | `xgboost_model.json`, `metrics.csv`, `weekly_metrics.csv`, `feature_importance.csv`, `future_forecast.csv`, `report.json` |
| [build_advisor_data.py](build_advisor_data.py) | **Step 3: browser packaging** | Exports validation residuals ([L73](build_advisor_data.py#L73)), versions the bundle with a SHA-256 hash of the model ([L114](build_advisor_data.py#L114)) and compresses the trees into nested arrays (`pack_node`) |
| [public/data/](public/data/) | Static browser data | `advisor.json` (~205 KB, loaded first), `advisor-replay.json` (~132 KB, lazy), `advisor-trees.json` (~1.1 MB, lazy) |
| [scheduled_training.py](scheduled_training.py) | **Weekly candidate builder** | Runs steps 1–3 in a fresh folder and never touches the published model. See [4.2](#42-weekly-retraining-github-actions) |

**Model configuration** ([xgboost_hybrid.py:129](xgboost_hybrid.py#L129)): `XGBRegressor` with `objective='reg:absoluteerror'` (trained on MAE), 700 max trees with early stopping (319 kept), `max_depth=6`, `learning_rate=0.05`, `tree_method='hist'`.

**Chronological split** (from [report.json](xgboost_results/report.json)): train to 2024-09-10 → validation to 2024-11-05 → test to 2024-12-31. The test set is never used for model selection.

**Results on the held-out test set** ([metrics.csv](xgboost_results/metrics.csv), [weekly_metrics.csv](xgboost_results/weekly_metrics.csv)):

| Model | Daily MAE | Daily WAPE | Weekly WAPE (697 windows) |
|---|---|---|---|
| Seasonal naive baseline | 8.64 | 53.9% | 21.1% |
| Manual statistical baseline | 6.82 | 42.5% | 19.1% |
| **XGBoost (selected)** | **6.11** | **38.1%** | **16.4%** |

Most important features ([feature_importance.csv](xgboost_results/feature_importance.csv)), in order: `mean_28` (28-day average sales), `target_month`, `mean_14`, `category_code`, `product_id_code`.

### 4.2 Weekly retraining (GitHub Actions)

| File | Role |
|---|---|
| [.github/workflows/weekly-training.yml](.github/workflows/weekly-training.yml) | Runs **every Monday at 07:00 IST** (`cron: '30 1 * * 1'`, [L5](.github/workflows/weekly-training.yml#L5)) or by hand with an optional *force* dry run. Sets up Python 3.12, installs [requirements.txt](requirements.txt), runs the staging script and uploads the candidate as a build artifact kept for 14 days ([L41](.github/workflows/weekly-training.yml#L41)). Uses read-only repo permissions |
| [scheduled_training.py](scheduled_training.py) | Cleans the CSV with `enrich_fmcg.py`. **Skips** if there is no newer data than the published model ([L41](scheduled_training.py#L41)). Otherwise it trains with `xgboost_hybrid.py`, applies the quality gates, builds the browser bundle with `build_advisor_data.py` and checks it matches the training report. It writes `weekly-training.json` with the status `skipped`, `rejected` or `candidate-ready` ([L67](scheduled_training.py#L67)) |

**Quality gates.** A candidate is rejected unless all three hold:

1. Its weekly WAPE is at least as good as the statistical baseline ([L51](scheduled_training.py#L51)).
2. It scores at least 30 complete series-weeks ([L53](scheduled_training.py#L53)).
3. It covers every series in both the test set and the forecasts ([L55](scheduled_training.py#L55)).

**Human in the loop.** The workflow **never deploys** on its own. A person reviews the report, then promotes `stocksense_data/`, `xgboost_results/` and `public/data/` together in a pull request. The previous commit is kept for rollback.

![Weekly retraining flow](docs/diagrams/weekly-retraining.png)

<details>
<summary>Mermaid source for this diagram (editable)</summary>

```mermaid
flowchart LR
  A["Monday cron or manual run"] --> B["Clean CSV"]
  B --> C{"Newer data than<br>published model?"}
  C -->|No| S["skipped"]
  C -->|Yes| D["Train XGBoost"]
  D --> E{"Quality gates pass?"}
  E -->|No| X["rejected + reasons"]
  E -->|Yes| F["Build browser bundle<br>and verify it"]
  F --> G["candidate-ready artifact"]
  G --> H["Human review + PR"]
```
</details>

### 4.3 App shell and routing

| File | Role |
|---|---|
| [index.html](index.html) | HTML entry point, page title and fonts |
| [src/main.jsx](src/main.jsx) | Mounts `<App />` with `createRoot` in `React.StrictMode` |
| [src/App.jsx](src/App.jsx) | **Central state and view router.** Holds products, decisions, offers, events and settings. `renderMainView()` ([L418](src/App.jsx#L418)) switches between views. `VIEWS_WITH_DC` ([L31](src/App.jsx#L31)) decides which screens show the Decision Centre. **The app opens on Overview** ([L49](src/App.jsx#L49)). Only the `#disaster-preparedness` URL hash opens the cyclone screen instead |
| [src/components/Sidebar.jsx](src/components/Sidebar.jsx) | Navigation menu. `NAV_GROUPS` ([L4](src/components/Sidebar.jsx#L4)) defines the four groups shown above, with live badge counts for pending orders and offers |
| [src/components/TopBar.jsx](src/components/TopBar.jsx) | Product search and pending-order count (storefront only) |
| [src/components/Toast.jsx](src/components/Toast.jsx) | Pop-up confirmation messages |

### 4.4 ReStockly advisor (the model-driven screen)

| File | Role |
|---|---|
| [src/views/AdvisorView.jsx](src/views/AdvisorView.jsx) | The UI: priority queue, product detail, "Why this recommendation", what-if policy sliders, staff decision, model card, audit export |
| [src/engine/advisorWorker.js](src/engine/advisorWorker.js) | **Web Worker.** Handles the messages `load`, `scenario`, `cyclone`, `calendar` and `replay`. Lazy-loads the tree and replay files only when needed |
| [src/engine/advisor.js](src/engine/advisor.js) | **Decision engine.** `assess()` simulates demand paths from validation residuals, then computes stock-out risk before delivery, the order-up-to quantity at the service target, shelf-life and max-order caps, pack rounding and excess risk. `compareWindows()` runs the historical replay |
| [src/engine/advisorTrees.js](src/engine/advisorTrees.js) | **XGBoost inference in JavaScript.** `predictTrees()` walks all 319 trees with `Math.fround` so it matches Python's float32 results. `explainHoliday()` re-runs the model with the holiday flag off to show how much a holiday changes demand |
| [src/views/advisor.css](src/views/advisor.css) | Advisor-specific styles |

**How a recommendation is produced:**

1. [AdvisorView.jsx:140](src/views/AdvisorView.jsx#L140) starts the worker and sends `load`.
2. The worker fetches `public/data/advisor.json` and runs `assess()` for all 270 series ([advisorWorker.js](src/engine/advisorWorker.js)).
3. The view ranks the series by stock-out risk before delivery, so the priority queue shows the most urgent first.
4. When the user changes a policy slider, the view sends a debounced `scenario` message and the worker recomputes only that series. Stale replies are discarded.
5. **Approve / Change / Reject** calls `decide()` ([AdvisorView.jsx:225](src/views/AdvisorView.jsx#L225)), which writes to `localStorage` ([L249](src/views/AdvisorView.jsx#L249)).
6. **Export** calls `downloadAudit()` ([L18](src/views/AdvisorView.jsx#L18)), which builds a CSV that is protected against formula injection (cells starting with `= + - @` are escaped).

### 4.5 Disaster preparedness (cyclone mode)

| File | Role |
|---|---|
| [src/views/CyclonePanel.jsx](src/views/CyclonePanel.jsx) | Staff enter or paste a weather bulletin, review the scenario and confirm it. The live weather lookup is at [L39](src/views/CyclonePanel.jsx#L39) |
| [src/engine/cyclone.js](src/engine/cyclone.js) | `phases` sets the demand curve: 3 preparation days of rising demand → landfall (−60%) → recovery rebound. `applyCyclone()` raises demand for essential items and delays deliveries. `assessCyclone()` re-runs the risk engine with 25% wider error bands. `simulatedCyclone()` provides a 7-day demo forecast that needs no API key. `validateCyclone()` rejects events outside the forecast dates |
| [src/services/weatherMiddleware.js](src/services/weatherMiddleware.js) | **Server-side** `/api/weather-alerts`. Geocodes the city, then fetches One Call 3.0 alerts and falls back to the 2.5 forecast if the key lacks alert access. Tags tropical events with a regex, truncates all fields and sets 7-second timeouts |

**Human in the loop:** a cyclone event only affects forecasts after staff press **Confirm**. Live weather and pasted text only pre-fill the form.

### 4.6 Storefront (start page and shop screens, synthetic data)

| File | Role |
|---|---|
| [src/data/initialData.js](src/data/initialData.js) | Synthetic shop: products (milk, bread, rice…), events (promos, paydays, festivals), `MARKET_CATALOG` of new items, `DEFAULT_SETTINGS`. "Today" is fixed at 27 Nov 2026 |
| [src/engine/forecast.js](src/engine/forecast.js) | **Lightweight forecaster.** `fitModel()` ([L85](src/engine/forecast.js#L85)) multiplies weekday pattern × level × trend × learned event uplift. `analyse()` backtests on the last 14 days to get reliability. `recommend()` ([L183](src/engine/forecast.js#L183)) sets the order quantity to expected demand + safety buffer − stock − on-order, rounded up to whole packs (z-scores at [L4](src/engine/forecast.js#L4)). `buildReasons()` ([L327](src/engine/forecast.js#L327)) writes the plain-English explanations. `analyzeOffer()` and `simulateMargin()` drive the Offers screen |
| [src/views/OverviewView.jsx](src/views/OverviewView.jsx) | **Start page.** KPI row, sales chart, items needing action, run-out list, upcoming events, and at the bottom a **compact calendar card** that opens the Calendar screen ([L96](src/views/OverviewView.jsx#L96)) |
| [src/views/StockView.jsx](src/views/StockView.jsx) | Stock list with filters |
| [src/views/OrderView.jsx](src/views/OrderView.jsx) | "What to order" with bulk approval |
| [src/views/RiskView.jsx](src/views/RiskView.jsx) | Run-out risk ranking |
| [src/views/OffersView.jsx](src/views/OffersView.jsx) | Discount and margin simulator for excess stock |
| [src/views/MarketView.jsx](src/views/MarketView.jsx) | Add new products from a catalog |
| [src/views/ForecastView.jsx](src/views/ForecastView.jsx) | Forecast line chart, an **AI forecast summary** panel (`ForecastSummary`, [L10](src/views/ForecastView.jsx#L10)), weekday pattern, learned event effects and a 14-day table |
| [src/views/CalendarView.jsx](src/views/CalendarView.jsx) | Full month calendar at the top ([L85](src/views/CalendarView.jsx#L85)), then add or delete events. Every event change refits the forecasts, which moves the refill dates |
| [src/views/HistoryView.jsx](src/views/HistoryView.jsx) | Log of past decisions |
| [src/views/SettingsView.jsx](src/views/SettingsView.jsx) | Service level, review cycle, lead times and pack sizes |
| Reusable components | [MonthCalendar](src/components/MonthCalendar.jsx), [ActionTable](src/components/ActionTable.jsx), [KpiRow](src/components/KpiRow.jsx), [EventStrip](src/components/EventStrip.jsx), [RunwayList](src/components/RunwayList.jsx), [SalesBarChart](src/components/SalesBarChart.jsx), [ForecastCharts](src/components/ForecastCharts.jsx), [Badges](src/components/Badges.jsx), [Icon](src/components/Icon.jsx) |
| [src/utils/format.js](src/utils/format.js) | Shared helpers: ₹ formatting (`rup`), `sortByRisk`, `fmtCover`, chart scale (`nice`) |

### 4.7 Calendar: refill dates and holidays

| File | Role |
|---|---|
| [src/components/MonthCalendar.jsx](src/components/MonthCalendar.jsx) | One component with two modes. **Full** (Calendar screen): month navigation, square day cells you can click, and a detail panel listing what to order that day, when it runs out, the delivery time and the suggested quantity. **Compact** (`compact` prop, Overview): a small grid plus the next four key dates. The whole card is a keyboard-accessible link to the Calendar screen ([L144](src/components/MonthCalendar.jsx#L144)) |
| `refillDates()` ([L18](src/components/MonthCalendar.jsx#L18)) | **Refill (order-by) date** = the product's forecast run-out date minus its supplier delivery days, never earlier than today. Run-out dates come from `recommend()` in [forecast.js](src/engine/forecast.js#L183) |
| `buildMarks()` ([L35](src/components/MonthCalendar.jsx#L35)) | Merges refill dates with events (festivals and holidays, promotions, paydays, local events) into one map of days |
| [src/styles/app.css](src/styles/app.css) | `.mc-*` classes: square cells (`aspect-ratio: 1/1`), green for refill days, peach for holidays, coloured dots for event types |

The calendar has no state of its own. It is computed from the same `products` and `events` as the rest of the app, so approving an order in the Decision Centre or adding an event updates the refill dates immediately.

### 4.8 Decision Centre and Shelf Buddy (AI assistant)

| File | Role |
|---|---|
| [src/components/DecisionCentre.jsx](src/components/DecisionCentre.jsx) | Side panel: recommended quantity, "Why this recommendation?", a bar chart showing how the number is worked out, forecast reliability meter, **Approve / Change / Reject / Undo**, and the Shelf Buddy box |
| [src/App.jsx:206](src/App.jsx#L206) `handleDecide` | Applies a decision: adds the quantity to on-order, recomputes the recommendation, logs it and moves to the next pending item. `handleUndo` ([L253](src/App.jsx#L253)) reverses it |
| [src/services/shelfBuddy.js](src/services/shelfBuddy.js) | **Client side.** `askShelfBuddy()` turns the product's real numbers (stock, demand, buffer, margin, shelf life, reasons) into a prompt. `summarizeForecast()` ([L84](src/services/shelfBuddy.js#L84)) builds the forecast-summary prompt for one product (14-day forecast with ranges, weekday pattern, event effects) or the whole store (every product ranked by urgency). Both send it through `callShelfBuddy()` ([L34](src/services/shelfBuddy.js#L34)) to `/api/shelf-buddy`. It never sees the API key |
| [src/views/ForecastView.jsx](src/views/ForecastView.jsx) `ForecastSummary` | **"Generate summary"** button on the Demand forecast screen, with a choice of *this product* or *whole store*. Replies are cached until stock or events change, and a note reminds the retailer to check the numbers |
| [vite.config.js:9](vite.config.js#L9) `shelfBuddyApi` | **Server side.** Validates the request (prompt of 8,000 characters at most), reads `GOOGLE_API_KEY` and calls Gemini with a 15-second timeout and low thinking level. Drops internal "thought" parts and returns friendly error messages |
| [src/components/RichText.jsx](src/components/RichText.jsx) | Safe Markdown renderer for AI replies (bullets, **bold**, lists). It builds React elements rather than raw HTML, so a reply cannot inject a script |

**Shelf Buddy request flow:**

![Shelf Buddy request flow](docs/diagrams/shelf-buddy-flow.png)

<details>
<summary>Mermaid source for this diagram (editable)</summary>

```mermaid
sequenceDiagram
  participant U as Store owner
  participant DC as DecisionCentre.jsx
  participant C as shelfBuddy.js
  participant S as Vite server - vite.config.js
  participant G as Gemini API
  U->>DC: Click Should I approve this order?
  DC->>C: askShelfBuddy with product, reasons, offer, question
  C->>S: POST /api/shelf-buddy with system + prompt
  S->>S: Validate, read GOOGLE_API_KEY from .env.local
  S->>G: generateContent with x-goog-api-key header
  G-->>S: Reply parts
  S-->>C: JSON with text
  C-->>DC: text
  DC->>U: RichText renders formatted advice
```
</details>

---

## 5. Security and privacy design

| Concern | How it's handled | Where |
|---|---|---|
| API keys in the browser | Keys are read with `loadEnv(mode, cwd, '')` and have **no `VITE_` prefix**, so Vite never bundles them | [vite.config.js:99](vite.config.js#L99), `.env.local` (gitignored) |
| Key sent in URL | Gemini key is sent in the `x-goog-api-key` header, not the query string | [vite.config.js:47](vite.config.js#L47) |
| Model name hidden from users | The UI shows only "Shelf Buddy", and the prompt tells it not to reveal which model it is | [shelfBuddy.js](src/services/shelfBuddy.js) |
| AI output injection (XSS) | `RichText` creates React elements and never uses `dangerouslySetInnerHTML` | [RichText.jsx](src/components/RichText.jsx) |
| CSV formula injection | Cells starting with `= + - @` are prefixed with `'` | [AdvisorView.jsx:18](src/views/AdvisorView.jsx#L18) |
| Abuse of endpoints | Method checks, input length limits, model ID regex, upstream timeouts, truncated responses | [vite.config.js](vite.config.js), [weatherMiddleware.js](src/services/weatherMiddleware.js) |
| Data residency | Staff decisions stay in the browser's `localStorage` and are exported only as CSV | [AdvisorView.jsx](src/views/AdvisorView.jsx) |
| AI scope | The AI **only advises**: it plays no part in forecasts, quantities or approvals, and the owner makes the final decision | [DecisionCentre.jsx](src/components/DecisionCentre.jsx) |

---

## 6. Performance design

- **Web Worker:** demand-path simulation for 270 series runs off the main thread, so the UI never freezes ([advisorWorker.js](src/engine/advisorWorker.js)).
- **Lazy loading:** only the ~205 KB `advisor.json` loads at start. The 1.1 MB trees load when someone asks for a holiday explanation, and the replay data loads when someone runs a replay.
- **Debounced what-if:** slider changes wait 20 ms and stale results are ignored ([AdvisorView.jsx](src/views/AdvisorView.jsx), the `scenario` effect).
- **Memoization:** `useMemo`, `useCallback` and `React.memo` (for example `PriorityQueue`, and the calendar's day map in `MonthCalendar`) avoid unneeded re-renders.
- **Versioned bundle:** the worker checks that the trees and forecasts share the same model hash before using them ([advisorWorker.js](src/engine/advisorWorker.js), `calendar` action).

---

## 7. Testing

Run with: `node --test tests/advisor.test.js tests/cyclone.test.js tests/weather.test.js` (**8 tests, all passing**).

| Test file | What it proves |
|---|---|
| [tests/advisor.test.js](tests/advisor.test.js) | The **JS tree evaluator matches the Python XGBoost export** for all series and horizons. A stock-out before delivery isn't hidden by a later order. Orders respect caps. All 270 series have 7-day forecasts. Replay is deterministic |
| [tests/cyclone.test.js](tests/cyclone.test.js) | Landfall date extraction and validation. Phases apply only to the confirmed region and products. Alerts fire before a delayed delivery. The simulated weather maps onto the forecast window |
| [tests/weather.test.js](tests/weather.test.js) | Weather endpoint with mocked `fetch`: alert access, forecast-only fallback and invalid key handling |

---

## 8. How to run it

```bash
npm ci            # install React + Vite
npm run dev       # start app + /api endpoints (http://localhost:5173)

# optional: regenerate data and model
python -m pip install -r requirements.txt
python enrich_fmcg.py FMCG_2022_2024.csv --out stocksense_data
python xgboost_hybrid.py --data stocksense_data --out xgboost_results --holdout-days 56
python build_advisor_data.py

# or run the whole weekly pipeline into a new folder (never overwrites the live model)
python scheduled_training.py --source FMCG_2022_2024.csv --out ./weekly-candidate
```

`.env.local` (server-side only):

```env
GOOGLE_API_KEY=...      # Shelf Buddy
WEATHER_API_KEY=...     # live cyclone alerts (optional)
```

The app opens on **Overview**. The advisor and cyclone simulation work **without any keys**. Only Shelf Buddy and live weather need them.

---

## 9. Judge Q&A cheat sheet: "show me where…"

| Likely question | Open this |
|---|---|
| "Where is the ML model trained?" | [xgboost_hybrid.py:129](xgboost_hybrid.py#L129) |
| "How does the model stay up to date?" | [weekly-training.yml](.github/workflows/weekly-training.yml) → [scheduled_training.py](scheduled_training.py) (quality gates at [L51–55](scheduled_training.py#L51)) |
| "What if a retrained model is worse?" | It's rejected automatically ([scheduled_training.py:51](scheduled_training.py#L51)). Even when it passes, a human promotes it by pull request |
| "How do I know when to reorder?" | [MonthCalendar.jsx:18](src/components/MonthCalendar.jsx#L18) `refillDates()`: run-out date minus delivery days |
| "How did you clean the data?" | [enrich_fmcg.py](enrich_fmcg.py) (`clean_source`) and [rejected_rows.csv](stocksense_data/rejected_rows.csv) |
| "How accurate is it? Compared with what?" | [metrics.csv](xgboost_results/metrics.csv), [weekly_metrics.csv](xgboost_results/weekly_metrics.csv) |
| "Which features matter most?" | [feature_importance.csv](xgboost_results/feature_importance.csv) |
| "How does the model run in the browser?" | [advisorTrees.js](src/engine/advisorTrees.js) and its parity test in [advisor.test.js](tests/advisor.test.js) |
| "How is the order quantity calculated?" | Advisor: [advisor.js](src/engine/advisor.js) `assess()`. Storefront: [forecast.js:183](src/engine/forecast.js#L183) `recommend()` |
| "How do you explain recommendations?" | [forecast.js:327](src/engine/forecast.js#L327) `buildReasons()`, [advisorTrees.js](src/engine/advisorTrees.js) `explainHoliday()` |
| "How do you handle uncertainty and risk?" | Residual-path simulation in [advisor.js](src/engine/advisor.js), residuals exported in [build_advisor_data.py:73](build_advisor_data.py#L73) |
| "What about disasters or unusual events?" | [cyclone.js](src/engine/cyclone.js), [CyclonePanel.jsx](src/views/CyclonePanel.jsx) |
| "Where does the AI come in?" | Two places: Shelf Buddy advice in the Decision Centre, and the **forecast summary** on the Demand forecast screen. Both use [shelfBuddy.js](src/services/shelfBuddy.js) → [vite.config.js:9](vite.config.js#L9) |
| "Can the AI make up numbers?" | The prompt passes only computed facts and tells it to use only those ([shelfBuddy.js:84](src/services/shelfBuddy.js#L84)). The UI shows the real table beside it and a reminder to check |
| "Is the API key exposed?" | [vite.config.js:99](vite.config.js#L99) (server-only env), then search the built `dist/` for the key: nothing found |
| "Who makes the final decision?" | Staff: [DecisionCentre.jsx](src/components/DecisionCentre.jsx) (Approve/Change/Reject), [AdvisorView.jsx:225](src/views/AdvisorView.jsx#L225) `decide()` |
| "Is there an audit trail?" | [AdvisorView.jsx:18](src/views/AdvisorView.jsx#L18) `downloadAudit()` → CSV |
| "Why is the UI fast?" | Web Worker in [advisorWorker.js](src/engine/advisorWorker.js), lazy files in [public/data/](public/data/) |
| "Did you test it?" | [tests/](tests/): 8 passing tests |

---

## 10. Known limitations (be upfront)

- The data is **synthetic** (a Kaggle FMCG dataset), so the simulated savings aren't real business results.
- Recorded sales during stock-outs understate true demand. The data has no measure of lost sales.
- The forecast horizon is **7 days**. Orders needing longer coverage are flagged rather than estimated.
- The `/api/*` endpoints run inside the Vite server (`npm run dev` / `npm run preview`). Static hosting would need a serverless function in their place.
- The storefront (including the calendar's refill dates) uses its own lightweight forecaster on synthetic shop data. The trained XGBoost model drives the ReStockly advisor screen.
- Weekly retraining stages a candidate only. Promoting it is a manual pull request, and the schedule needs a newer CSV committed to the repo to do anything.
