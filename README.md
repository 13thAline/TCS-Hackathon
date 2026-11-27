# StAnD — Stock Analysis Dashboard

This repository contains the data pipeline and trained sales forecaster for the TCS Technology Day retail advisor. The browser advisor shows seven-day trained forecasts, ranks replenishment priorities, estimates stock-out and excess risk, and supports scenario analysis, local staff decisions, and policy replay.

[System architecture and implementation plan](ARCHITECTURE.md)

## Run the browser advisor

```bash
npm ci
npm run dev
```

Open the URL printed by Vite. The default **StAnD advisor** screen uses the trained model and the packaged 2024-12-31 inventory snapshot. The sample storefront screens use their own synthetic data. The advisor works as a static Vite build and requires no API key or backend.

```bash
# Rebuild the browser data after regenerating the cleaned CSVs and model results.
python -m pip install -r requirements.txt
python xgboost_hybrid.py --data stocksense_data --out xgboost_results --holdout-days 56
python build_advisor_data.py

node --test tests/advisor.test.js
npm run build
```

## Project structure

```text
TCS-Hackathon/
├── README.md
├── ARCHITECTURE.md
├── requirements.txt
├── FMCG_2022_2024.csv          # Original synthetic FMCG source
├── enrich_fmcg.py              # Validates the source and generates the data below
├── src/                      # React UI, advisor worker, decision and replay engines
├── public/data/              # Versioned forecasts, replay inputs and compact tree export
├── build_advisor_data.py      # Builds the static browser bundle
├── xgboost_hybrid.py          # Offline training and evaluation
├── xgboost_results/           # Model, forecasts and benchmark outputs
└── stocksense_data/
    ├── sales.csv               # Daily sales, prices, promotions, and lagged sales features
    ├── inventory.csv           # Stock, receipts, lead times, reorder levels, and latest snapshots
    ├── calendar.csv            # Weekdays, weekends, Polish holidays, and date splits
    ├── backtest.csv            # Weekly forecast origins and historical outcomes
    ├── rejected_rows.csv       # Invalid source records and the fields that failed validation
    └── data_quality.json       # Coverage, data quality counts, dates, and assumptions
```

## Regenerate the data

```bash
python -m pip install -r requirements.txt
python enrich_fmcg.py FMCG_2022_2024.csv --out stocksense_data
```

Use `--region PL-Central --channel Retail` to generate one region and channel, and `--future-days 30` to change the calendar horizon. By default the script includes every product, region, and channel and extends the calendar by 90 days. Once the dependencies are installed, generation runs locally. The generated CSVs and JSON can be served as static assets for a browser app.

## Source and cleaning

The source is Beata Faron's synthetic FMCG Daily Sales dataset. It has 190,757 rows from 2022-01-21 through 2024-12-31. The pipeline retained 190,754 rows covering 30 SKUs, five categories, three regions, and three sales channels. It rejected three records with negative stock, receipts, and sales. `source_record` in the rejection file counts data records from 1 after the header.

- Join sales and inventory on `date, product_id, region, channel`, and join the calendar on `date`. Each SKU–region–channel combination represents one inventory series. Pack type varies within every series, so it remains a daily sales attribute.
- Missing observations are left blank or absent. The 33,703 missing series-days are counted from each series' first observation through 2024-12-31. An observed zero remains zero.
- The 3,860 zero-stock observations flag sales that may have been constrained. Use recorded sales as the observed outcome. The dataset does not measure unmet demand.
- Use `is_latest_snapshot` to select the latest record per series. Compare its date with `as_of_date` in the quality report to show how old the stock observation is. At the dataset cutoff, 44 of 270 snapshots were older than the cutoff date.

## Forecasting and evaluation

`sales.csv` provides exact 1-day and 7-day lags and trailing calendar-day summaries. Each trailing feature uses observations before the row date. `inventory.csv` estimates lead time from up to 90 prior days, with a three-day default for sparse history. Its reorder level uses positive-stock observations, a 95% service target, and an independent daily demand approximation. Reported stock is a snapshot proxy with unknown timing. Treat receipts as a separate historical outcome when interpreting it.

`calendar.csv` labels weekends and Polish public holidays and partitions dates into `train`, `test`, and `future`. Historical promotions are observed on individual sales rows. Future promotion plans are unknown and the calendar's `planned_promotion` column is blank. An app can supply a planned promotion as a forecast input and measure calendar effects using the available history.

`backtest.csv` covers all 270 series and all 30 products across eight non-overlapping seven-day windows from 2024-11-06 through 2024-12-31. Each row carries an origin date, the most recent stock snapshot available at that origin, and the subsequent observations. To evaluate a forecast, use only history through the origin and calendar information available in advance. Reserve realized promotions, deliveries, stock, and sales after the origin for evaluation.

- Use `complete_sales_window` for seven-day observed-sales comparisons. Of the 2,160 evaluation rows, 698 have all seven days observed, covering 259 of 270 series.
- Use `complete_in_stock_window` as a more conservative demand comparison. It covers 605 windows with seven observed days and positive reported stock each day, spanning 254 series and all 30 SKUs. Report scoring coverage alongside any error metric.
- Compare simulated replenishment against recorded sales, receipts, and reported zero-stock days with the simulator's assumptions stated explicitly. The data supports a historical comparison, while stock timing and lost demand remain unknown.

## Cyclone preparedness demo

Choose **Disaster preparedness** in the main sidebar or open the app at `/#disaster-preparedness`. Select a staff report, or choose a weather bulletin or news excerpt and paste the text. A single ISO date can prefill landfall. Confirm the date, affected region, peak essential-demand uplift, and supplier delay using **Review cyclone scenario**, then **Confirm and apply cyclone**. For the bundled data, try landfall on **2025-01-04** and search for `RE-` to inspect packaged-food proxies. **Clear confirmed event** restores the normal forecast.

Click **Load simulated 7-day weather** to use a fixture without an API key. It shows invented conditions, gusts and rainfall for the next seven calendar days, with landfall on day four. The table shows how those dates map to the historical sales replay window. Review and confirm the prefilled scenario to calculate the order and stock-out risk.

The confirmed event changes the three preparation days, landfall and disrupted trading, then recovery. It applies essential-item uplift to matched products and a trading slowdown to every affected series. It delays receipts scheduled from three days before through two days after landfall, and uses 25% wider forecast errors on affected dates as a stress assumption. The forecast detail shows the baseline and scenario quantities, risk, safety buffer, and phased daily forecast. Staff decisions include the confirmed signal and effective delivery assumptions in the local audit CSV.

This is a scenario on a historical inventory snapshot. The app accepts pasted weather and news excerpts locally. The optional OpenWeather lookup shows live data alongside the historical demo. Water, batteries and candles are absent from the bundled catalog. When a delayed delivery reaches beyond the seven-day forecast, the app surfaces risk over the available days and withholds the order estimate. Historical replay uses its original benchmark inputs.

```bash
node --test tests/advisor.test.js tests/cyclone.test.js
npm run build
```

Shelf Buddy is available in the sample storefront’s Decision Centre. Vite serves the Gemini endpoint when `GOOGLE_API_KEY` is set in `.env.local`. The StAnD advisor and disaster scenario run locally without that key.

### Optional live integrations

Vite reads the following server-side settings from `.env` or `.env.local`. Restart Vite after changing them.

```env
GOOGLE_API_KEY=your_gemini_key
WEATHER_API_KEY=your_openweather_key
# Optional override. The default is gemini-3.8-flash.
GEMINI_MODEL=gemini-3.8-flash
```

- **Gemini** powers Shelf Buddy in **Sample storefront → Decision Centre**.
- **OpenWeather** powers **Disaster preparedness → Check live weather alerts**. Use a city with its country code, such as `London,GB`, or latitude and longitude. Government alerts use One Call 3.0. If the key can access only the standard forecast, the UI displays conditions and offers the pasted-bulletin workflow. Using an alert copies evidence and still requires separately entering and confirming landfall.
- The keys stay on the Vite server. The bundled predictor and staff-entered cyclone scenarios run without either service.

## Weekly model training

GitHub Actions checks the committed `FMCG_2022_2024.csv` every Monday at **07:00 IST** (01:30 UTC). To supply new data, commit a schema-compatible CSV at that path. The job skips if cleaning finds no observations newer than the published model cutoff. An unchanged dataset can be used to exercise the entire pipeline via **Actions → Weekly model training → Run workflow → force**.

Candidates train on the chronological data split and are checked against the statistical baseline on the latest 56-day holdout. They must cover all eligible series and score at least 30 complete series-weeks. Passing runs build a matching browser bundle and upload it with the cleaned data, trained model, and test results as a GitHub Actions artifact. The workflow leaves the deployed model untouched. Review the candidate report and promote the extracted `stocksense_data/`, `xgboost_results/`, and `public/data/` together in a pull request. Keep the previous commit available for rollback.

To run the same pipeline locally with a new file, use an output directory that does not already exist:

```bash
python -m pip install -r requirements.txt
python scheduled_training.py --source FMCG_2022_2024.csv --out /tmp/restockly-weekly-candidate
```
