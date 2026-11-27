# StAnD architecture

StAnD is a static browser application for store staff. It forecasts sales for each SKU–region–channel combination, recommends an order, ranks urgency, and explains the decision. Staff can run scenarios, inspect historical comparisons, and record an approval, edit, or rejection. The demo uses the inventory cutoff of 2024-12-31 and displays that date alongside the forecast.

## System overview

```mermaid
flowchart LR
  subgraph Offline
    A[Source FMCG CSV] --> Q[Gate 1 · data quality and coverage]
    Q --> D[Sales, inventory and calendar]
    D --> T[XGBoost training]
    T --> V[Gate 2 · chronological validation]
    V --> P[Versioned model, forecasts and residuals]
    D --> B[Historical windows and observations]
  end
  subgraph Browser
    P --> W[Worker · forecast and scenarios]
    B --> S[Worker · historical replay]
    M[Local inventory and product policies] --> R[Risk and order calculation]
    W --> R
    R --> G[Gate 3 · constraints and review]
    G --> U[Priority queue, alerts and product detail]
    S --> U
    G --> X[Local audit log]
    U -->|Staff decision| X
    X --> E[CSV export]
    U --> N[Deterministic explanation]
    N --> L[Optional local text rewrite]
  end
```

| Repository area | Responsibility | State |
|---|---|---|
| `enrich_fmcg.py`, `stocksense_data/` | Source validation, clean CSVs, rejection log, calendar and holdout windows | Built |
| `xgboost_hybrid.py`, `StockSense_XGBoost_Hybrid.ipynb` | One global trained sales forecaster, statistical baselines and chronological evaluation | Built |
| `xgboost_results/` | Model JSON, feature and encoding metadata, forecasts, test predictions, metrics and initial replenishment estimates | Built |
| `build_advisor_data.py`, `public/data/` | Versioned browser data, validation residuals, forecast vectors and lazy replay inputs | Built |
| `src/engine/advisorWorker.js`, `advisorTrees.js` | Worker, tree inference, holiday sensitivity and lazy asset loading | Built |
| `src/engine/advisor.js` | Residual-based risk, quantity calculation, policy constraints and replay | Built |
| `src/views/AdvisorView.jsx` | Priority queue, alerts, scenarios, replay, approvals, audit and model card | Built |

## Data and deployment contract

- Join sales and inventory on `date, product_id, region, channel` and calendar on `date`. Package browser-ready daily history, latest stock snapshots, calendar, product policies, and model artifacts as static files. Keep raw CSVs outside the startup payload.
- Key product policy by SKU, with optional region and channel overrides. Store pack size, maximum order or storage limit, lead time, review period, shelf life, and optional unit cost and markdown or disposal cost. Store source and effective date for each assumption. Display missing inputs and label any demo defaults as synthetic. The FMCG dataset supplies no batch expiry or cost records, and its pack-type label varies within a series.
- Assign the bundle a version, data cutoff, supported horizons, feature schema and model version. Carry these into every decision and replay. All baseline app functionality runs locally after the static assets load. The app needs no login, API key, or prediction service.

## Gate 1 · Data quality and coverage

Reject structurally invalid data such as duplicate keys and quarantine invalid rows with the original record number and reason. Preserve missing dates as gaps. Flag suspicious prices and sales spikes against trailing history for review. Retain legitimate events and use thresholds learned from prior observations when testing a cleaning policy.

Flag zero-stock sales as potentially censored. The existing model was trained on recorded sales, including potentially constrained observations. A future anomaly-aware training run should exclude those targets or fit a documented imputation using history available at each origin. Compare it to the frozen benchmark before promotion. Preserve original observations for evaluation.

Show history coverage, missing days and snapshot age per series. Mark insufficient history as low confidence and block new order recommendations when the stock snapshot is stale or essential policy inputs are missing. Product-level data is sufficient. Keep source records and local audit data on the device.

## Forecasting and Gate 2 · Validation and monitoring

- Use the existing seven-day XGBoost forecast for the initial view. Validation selected 100% XGBoost. The frozen test run used 2024-11-06 through 2024-12-31 and scored 12,836 observed rows across 30 SKUs and 270 series. Daily MAE was 6.11 units. Weekly WAPE was 16.35% across 697 scored complete windows, compared with 19.07% for the statistical baseline.
- The live worker must reproduce feature order, encodings, missing-value routing, cutoff rules, and tree output. Compare its predictions with Python fixture outputs before enabling interactive model inference. Use the packaged forecast for the initial snapshot while that integration is underway.
- Learn fallback eligibility from validation only. Where a series has enough validation observations, use the baseline if it beats XGBoost under the same metric and coverage rules. Otherwise use validated category or pooled evidence and label the confidence level. Review category and sales-volume bands for WAPE, signed bias, and coverage. Reserve the final test dates for reporting. Report MAE where actual volume is zero.
- Export validation residuals by forecast origin and horizon, with category and availability flags, for risk calibration. Compare recent realized error and signed bias with their validation references once enough new observations arrive. Show a retraining prompt only when the configured threshold and minimum coverage are both reached. Monitor observed sales separately from potentially stock-constrained periods.
- Treat a planned promotion as an explicit scenario. The shipped model lacks a future promotion feature. Estimate a separate uplift from training history where there is enough matched evidence, or display a configured scenario assumption. Use counterfactual forecasts to explain calendar sensitivity, and label any assumed uplift. Holiday labels follow the supplied Polish calendar.

## Decision engine and Gate 3 · Guardrails and review

1. Build daily demand scenarios from a forecast and validation residuals. Resample whole residual paths where available to preserve cross-day error correlation. Clamp sampled daily demand to zero or above. Use fixed scenario seeds to make what-if comparisons repeatable. Label probabilities as estimates and show low confidence when calibration is sparse.
2. Estimate stock-out risk as the share of simulated paths where demand exceeds available stock before replenishment arrives. Add confirmed inbound quantities on their expected arrival days. Show risk before first delivery and change in risk after the proposed order over the review period. An order arriving later cannot solve a shortage before it arrives.
3. Set the order-up-to target to the configured service quantile of demand over lead time plus review period. Subtract usable on-hand stock and confirmed inbound stock in that period. Apply storage and max-order caps. When the protection period exceeds the validated seven-day horizon, flag the scenario for review until a longer forecast is validated.
4. Calculate shelf-life caps using days and units. Estimate usable demand from delivery through expiry, subtract stock expected to compete with the new receipt over that period, and cap the order at the remaining demand. For shelf-life inputs beyond the available forecast, require an explicit extended forecast or a staff-entered cap. Without batch expiry dates, label the result as a shelf-life proxy. Show excess risk as the share of paths with projected unsold stock at expiry or above the configured days-of-cover limit.
5. Round to the next pack when it fits within all hard caps. If it exceeds a cap, round down to the largest allowed pack and show any resulting service shortfall. Use a non-negative order and attach the binding constraint. Rank by stock-out risk, time to shortage, and expected shortage units. Surface high-risk rows as in-app alerts. Route low-confidence, constraint-limited and high-value orders to review.

### Oversight and traceability

Record a local audit event for each issued recommendation and staff decision. Include timestamp, run ID, SKU and location, model and policy versions, data cutoff, scenario inputs, forecast and risk summaries, quantity and caps, decision status, and reason for an edit or rejection. Persist browser-local decisions in localStorage and provide a CSV download. Approvals stay local in the demo.

The model card shows intended use, training and test dates, validation-selected policy, metrics and coverage, data provenance, risk assumptions, and limitations. Place inventory freshness and confidence next to the order. A staff member can drill into the evidence before approving.

The explanation template is always available. An optional, user-enabled on-device LLM may rewrite the structured facts into plain language or translate a query into allowlisted filters. It receives facts after the calculation. Reject new or changed numeric claims, altered units, or unsupported action claims, and retain the template on timeout or failure. Filter queries execute against local data after schema validation. The LLM has no role in predictions, approvals, or inventory computation.

## Historical replay and benefit reporting

Replay the last configurable number of complete test weeks. Start each window with its origin stock snapshot. Feed both policies the same daily recorded sales proxy. Compare an advisor policy with a historical-receipts replay and show actual reported zero-stock days separately as a reference. The advisor policy places its own orders and receives them after the estimated lead time. Use the same demand proxy and clearly document treatment of in-flight receipts, stock snapshot timing, FIFO assumptions and missing days.

Publish simulated shortage days, unfilled units, end-of-window excess units and expiry proxies. Monetize only with visible unit cost, lost-margin and disposal assumptions. Display the included and excluded windows, and label the savings and avoided stockouts as simulated estimates. Exclude incomplete outcome windows from paired scoring by default. The source has no latent demand, confirmed spoilage, or actual lost-profit measurements.

## Latency and integration checks

Load the small priority and forecast bundle first. Load historical details and tree artifacts on demand. Use a Web Worker for history parsing, live inference, uncertainty calculations and replay. Cache immutable assets by bundle version and memoize a scenario by product, origin, model and policy inputs. Debounce what-if controls and recompute the selected series. Discard stale worker responses after a newer slider change. Run the optional explanation after rendering the numeric recommendation.

Target under 100 ms for a warm selected-product update on the demo device. Measure cold asset load, warm p50 and p95, and replay time independently. Verify Python/browser forecast parity, all 270 series, stale and sparse inputs, pack rounding under caps, early stockout despite a later delivery, deterministic replay, and a complete approval-to-audit-export flow.

### Demo workflow

1. Load static forecasts and stock, then render the priority queue and product detail.
2. Add risk, guardrails, what-if scenarios, and the approval and audit flow.
3. Add paired historical replay and the model card using the actual test metrics.
4. Verify browser tree parity, measure latency, and add the optional explanation rewrite if time permits.

## Integrated demo and boundaries

The default React view uses the trained model's packaged predictions and a validation-selected statistical fallback per series or category. A worker computes risks and loads the browser tree model when a holiday explanation is requested. All 1,890 browser tree predictions are checked against the original Python export. The scenario applies a staff-entered promotion uplift and accepts inbound timing, shelf life, pack size and order caps. Staff approvals, edits and rejections stay in local storage and can be exported.

The app reports data quality and category drift against the frozen validation and test periods. It flags spikes and potentially constrained sales while preserving the trained benchmark. Live drift requires newer outcomes. The optional LLM is outside this demo. The deterministic explanation and model counterfactual are available locally.

The default eight-week replay uses one order decision per origin and scores 551 fresh-stock, policy-eligible windows. The historical-receipts simulation ends with 713,569 units and zero shortage-days. The advisor ends with 40,484 units and 50 shortage-days. These are aggregate simulated outcomes across reset windows. Aggregate ending stock is a comparison proxy, and the synthetic dataset cannot establish real wastage, lost demand, or savings.

### Cyclone signal

`src/views/CyclonePanel.jsx` converts staff input or a pasted source into a dated, region-scoped scenario. The staff confirmation is required before the advisor worker uses the event. `src/engine/cyclone.js` applies the phase curve and receipt delay to the saved forecast and policy. It widens residuals on affected days to stress-test uncertainty. The worker recomputes the priority queue and selected SKU, preserving the trained baseline for comparison. The existing decision gate still checks freshness, horizon, and quantity caps. Review is shortened and disclosed when an effective delivery fits inside the forecast but the original review period does not. An order is withheld if delivery or required shelf-life coverage cannot be forecast. Staff decisions include the event and effective policy in the audit export.
