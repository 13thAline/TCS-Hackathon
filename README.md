# Retail Smart Stock & Replenishment Advisor

This repository prepares the data for the TCS Technology Day retail advisor. The planned browser app will forecast product demand, recommend order quantities, prioritize urgent replenishment, flag stock-out and excess-inventory risk, alert store staff, and explain its recommendations. The current deliverable is the data pipeline and historical evaluation inputs.

## Project structure

```text
TCS-Hackathon/
├── README.md
├── requirements.txt
├── FMCG_2022_2024.csv          # Original synthetic FMCG source
├── enrich_fmcg.py              # Validates the source and generates the data below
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
