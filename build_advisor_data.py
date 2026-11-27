"""Build the versioned static input for the browser advisor from the saved benchmark."""
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

from xgboost_hybrid import KEY, make_examples, read

DATA = Path('stocksense_data')
RESULTS = Path('xgboost_results')
OUT = Path('public/data')
report = json.loads((RESULTS / 'report.json').read_text())
train, validation, end = [pd.Timestamp(report[key]) for key in (
    'train_end', 'validation_end', 'test_end'
)]
sales, inventory, calendar = read(DATA)
examples = make_examples(sales, calendar, train, validation, end, 2,
                         report['known_promotions_assumption'])
examples['manual'] = examples.manual_base
for field, factor in report['manual_event_factors'].items():
    examples.loc[examples[field].eq(1), 'manual'] *= factor
for field, mapping in report['category_encodings'].items():
    examples[field + '_code'] = examples[field].map(mapping).fillna(-1)
calibration = examples.loc[examples.split.eq('validation')].copy()
model_path = RESULTS / 'xgboost_model.json'
model = xgb.Booster()
model.load_model(model_path)
calibration['model'] = model.inplace_predict(calibration[report['features']].astype('float32')).clip(min=0)
calibration['model'] = (calibration.model * report['xgboost_weight']
                        + calibration.manual * report['manual_weight'])
calibration['error_model'] = (calibration.actual - calibration.model).abs()
calibration['error_manual'] = (calibration.actual - calibration.manual).abs()
pooled = calibration.groupby('category')[['error_model', 'error_manual']].sum()
known_stock = inventory[KEY + ['date', 'reported_stock_units']].rename(columns={'date': 'target_date'})
calibration = calibration.merge(known_stock, on=KEY + ['target_date'], validate='many_to_one')
forecast = pd.read_csv(RESULTS / 'future_forecast.csv')
latest = pd.read_csv(RESULTS / 'replenishment_7d.csv').set_index(KEY)
catalog = sales.drop_duplicates(KEY, keep='last').set_index(KEY)
quality_observations = sales[KEY + ['date', 'quantity_sold', 'rolling_avg_30', 'rolling_std_30']].merge(
    inventory[KEY + ['date', 'reported_stock_units']], on=KEY + ['date'], validate='one_to_one',
)
quality_observations['zero_stock'] = quality_observations.reported_stock_units.eq(0)
quality_observations['spike'] = (~quality_observations.zero_stock) & (
    quality_observations.quantity_sold > quality_observations.rolling_avg_30
    + 3 * quality_observations.rolling_std_30.clip(lower=1)
)
series_quality = quality_observations.groupby(KEY).agg(
    days=('date', 'size'), constrained=('zero_stock', 'sum'), spikes=('spike', 'sum'),
)
keys = list(forecast.groupby(KEY).groups)
series_ids = {key: '|'.join(key) for key in keys}
calibration_by_series = dict(list(calibration.groupby(KEY)))
outputs = []
for key, days in forecast.groupby(KEY):
    stock = latest.loc[key]
    product = catalog.loc[key]
    quality_row = series_quality.loc[key]
    hist = calibration_by_series.get(key, calibration.iloc[:0])
    errors = hist[['error_model', 'error_manual']].sum() if len(hist) >= 21 else pooled.loc[product.category]
    chosen = 'manual' if errors.error_manual < errors.error_model else 'hybrid'
    outputs.append(dict(
        id=series_ids[key], sku=key[0], region=key[1], channel=key[2],
        label=product.product_name, category=product.category, stock=int(stock.current_stock),
        age=int(stock.inventory_age_days), lead=int(stock.lead_time_days),
        formula=chosen, validationRows=len(hist), observedDays=int(quality_row.days),
        constrained=int(quality_row.constrained), spikes=int(quality_row.spikes),
        forecast=days.sort_values('horizon')[chosen].round(3).tolist(),
    ))

residuals = {}
for source, column in [('hybrid', 'model'), ('manual', 'manual')]:
    clean = calibration.loc[calibration.reported_stock_units.gt(0)].copy()
    clean['error'] = clean.actual - clean[column]
    for category, rows in clean.groupby('category'):
        paths = rows.pivot(index=KEY + ['origin'], columns='horizon', values='error').dropna()
        residuals.setdefault(source, {})[category] = paths.round(3).to_numpy().tolist()
    paths = clean.pivot(index=KEY + ['origin'], columns='horizon', values='error').dropna()
    residuals[source]['all'] = paths.round(3).to_numpy().tolist()

metrics = pd.read_csv(RESULTS / 'metrics.csv')
weekly_metrics = pd.read_csv(RESULTS / 'weekly_metrics.csv')
test = pd.read_csv(RESULTS / 'test_predictions.csv')
test = test.merge(
    inventory[KEY + ['date', 'quantity_received', 'reported_stock_units']].assign(
        target_date=lambda rows: rows.date.dt.strftime('%Y-%m-%d')
    ).drop(columns='date'),
    on=KEY + ['target_date'], validate='many_to_one',
)
windows = pd.read_csv(DATA / 'backtest.csv').query('complete_sales_window == 1')
test = test.merge(
    windows[KEY + ['origin_date', 'stock_at_origin', 'snapshot_age_days']],
    left_on=KEY + ['origin'], right_on=KEY + ['origin_date'], validate='many_to_one',
)
formula_by_series = {item['id']: item['formula'] for item in outputs}
lead_at_origin = inventory.set_index(KEY + ['date']).lead_time_days
replays = []
for (*key, origin), group in test.groupby(KEY + ['origin']):
    if len(group) != 7 or group.snapshot_age_days.iloc[0] != 0:
        continue
    group = group.sort_values('horizon')
    series_id = series_ids[tuple(key)]
    replays.append(dict(
        id=series_id, origin=origin, stock=int(group.stock_at_origin.iloc[0]),
        lead=int(lead_at_origin.loc[(*key, pd.Timestamp(origin))]),
        actual=group.actual.astype(int).tolist(), receipts=group.quantity_received.tolist(),
        zero=int(group.reported_stock_units.eq(0).sum()),
        forecast=group[formula_by_series[series_id]].round(3).tolist(),
    ))

OUT.mkdir(parents=True, exist_ok=True)
version = hashlib.sha256(model_path.read_bytes()).hexdigest()[:12]
quality = json.loads((DATA / 'data_quality.json').read_text())
all_test = pd.read_csv(RESULTS / 'test_predictions.csv')
quality_metrics = []
for group, recent in all_test.groupby('category'):
    prior = calibration.loc[calibration.category.eq(group)]
    recent_error = recent.hybrid - recent.actual
    validation_wape = float(prior.error_model.sum() / prior.actual.sum())
    test_wape = float(recent_error.abs().sum() / recent.actual.sum())
    quality_metrics.append(dict(category=group, rows=len(recent), validation=validation_wape,
                                wape=test_wape, bias=float(recent_error.sum() / recent.actual.sum()),
                                drift=len(recent) >= 100 and test_wape > validation_wape + 0.10))
bundle = dict(
    version=version, quality=quality_metrics, rejected=quality['rejected_rows'],
    missingDays=quality['missing_series_days'], observedZero=quality['rows_with_reported_zero_stock'],
    origin=end.date().isoformat(), trainEnd=train.date().isoformat(),
    validationEnd=validation.date().isoformat(), weeks=sorted(test.origin.unique().tolist()),
    dates=forecast.target_date.drop_duplicates().sort_values().tolist(),
    holidays={day.date().isoformat(): name for day, name in calendar.holiday_name.dropna().items()},
    products=outputs, residuals=residuals, scored=report['scored_test_rows'],
    daily=metrics.query('split == "test" and model == "hybrid"').iloc[0].MAE,
    weekly=weekly_metrics.query('model == "hybrid"').iloc[0].WAPE_pct,
    baseline=weekly_metrics.query('model == "manual"').iloc[0].WAPE_pct,
)
feature_index = {name: i for i, name in enumerate(report['features'])}


def pack_node(node):
    if 'leaf' in node:
        return node['leaf']
    children = {child['nodeid']: child for child in node['children']}
    return [feature_index[node['split']], node['split_condition'], node['missing'] == node['yes'],
            pack_node(children[node['yes']]), pack_node(children[node['no']])]


base = json.loads(model_path.read_text())['learner']['learner_model_param']['base_score']
offset = json.loads(base)
future = examples.loc[examples.split.eq('future')]
vectors = {}
for key, days in future.groupby(KEY):
    values = days.sort_values('horizon')[report['features']].astype('float32').astype(object)
    vectors[series_ids[key]] = values.where(pd.notna(values), None).values.tolist()
trees = dict(
    version=version, base=offset[0] if isinstance(offset, list) else offset,
    holidayIndex=feature_index['is_holiday'],
    trees=[pack_node(json.loads(tree)) for tree in model.get_dump(dump_format='json')],
    vectors=vectors, weight=report['xgboost_weight'],
)
for name, payload in [('advisor', bundle), ('advisor-replay', replays), ('advisor-trees', trees)]:
    (OUT / f'{name}.json').write_text(json.dumps(payload, separators=(',', ':'), allow_nan=False) + '\n')
print(f'Packaged {len(outputs)} series, {len(replays)} complete replays, and validation residuals.')
