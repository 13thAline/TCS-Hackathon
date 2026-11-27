#!/usr/bin/env python3
"""Prepare three StockSense CSVs from the original Kaggle FMCG CSV.
Usage: python enrich_fmcg.py FMCG_2022_2024.csv --out stocksense_data
Requires pandas and numpy. No internet needed after downloading the source.
"""
import argparse, json
from pathlib import Path
import numpy as np
import pandas as pd
from datetime import date, timedelta

REQUIRED = 'date sku brand segment category channel region pack_type price_unit promotion_flag delivery_days stock_available delivered_qty units_sold'.split()
KEY = ['product_id','region','channel']
TEXT_COLUMNS = ['sku', 'brand', 'segment', 'category', 'channel', 'region', 'pack_type']
COUNT_COLUMNS = ['delivery_days', 'stock_available', 'delivered_qty', 'units_sold']
REVIEW_DAYS = 7
TEST_WINDOWS = 8


def clean_source(path):
    raw = pd.read_csv(path, dtype=str, keep_default_na=False)
    raw.columns = raw.columns.str.strip().str.lower()
    missing = set(REQUIRED) - set(raw.columns)
    if missing:
        raise ValueError(f'Missing source columns: {sorted(missing)}')

    data = raw[REQUIRED].copy()
    problems = pd.DataFrame(index=data.index)
    data['date'] = pd.to_datetime(data.date.str.strip(), format='%Y-%m-%d', errors='coerce')
    problems['date'] = data.date.isna()
    for column in TEXT_COLUMNS:
        data[column] = data[column].str.strip()
        problems[column] = data[column].eq('')
    for column in ['price_unit', 'promotion_flag', *COUNT_COLUMNS]:
        values = pd.to_numeric(data[column], errors='coerce')
        invalid = ~np.isfinite(values) | values.lt(0)
        if column in COUNT_COLUMNS:
            invalid |= values.mod(1).ne(0)
        if column == 'promotion_flag':
            invalid |= ~values.isin([0, 1])
        data[column] = values
        problems[column] = invalid

    rejected_mask = problems.any(axis=1)
    rejected = raw.loc[rejected_mask, REQUIRED].copy()
    rejected.insert(0, 'source_record', rejected.index + 1)
    rejected['invalid_fields'] = [
        ','.join(problems.columns[row]) for row in problems.loc[rejected_mask].to_numpy()
    ]
    data = data.loc[~rejected_mask].copy()
    for column in ['promotion_flag', *COUNT_COLUMNS]:
        data[column] = data[column].astype(int)
    return data, rejected, len(raw)


def make_backtest(data, cutoff):
    """Pair each weekly forecast origin with later observed outcomes for each series."""
    first_test_date = cutoff - pd.Timedelta(days=REVIEW_DAYS * TEST_WINDOWS - 1)
    series = data[KEY].drop_duplicates()
    windows = []
    for start in pd.date_range(first_test_date, cutoff, freq=f'{REVIEW_DAYS}D'):
        origin = start - pd.Timedelta(days=1)
        end = start + pd.Timedelta(days=REVIEW_DAYS - 1)
        snapshots = data.loc[
            data.date.le(origin), KEY + ['date', 'reported_stock_units']
        ].drop_duplicates(KEY, keep='last')
        snapshots = snapshots.rename(columns={
            'date': 'snapshot_date', 'reported_stock_units': 'stock_at_origin'
        })
        actuals = data.loc[data.date.between(start, end)].groupby(KEY).agg(
            observed_days=('date', 'size'),
            observed_sales_units=('quantity_sold', 'sum'),
            observed_receipts_units=('quantity_received', 'sum'),
            reported_zero_stock_days=('potential_stock_constraint', 'sum'),
        ).reset_index()
        window = series.merge(snapshots, on=KEY, how='left', validate='1:1')
        window = window.merge(actuals, on=KEY, how='left', validate='1:1')
        window['observed_days'] = window.observed_days.fillna(0).astype(int)
        window['complete_sales_window'] = window.observed_days.eq(REVIEW_DAYS).astype(int)
        window['complete_in_stock_window'] = (
            window.complete_sales_window.eq(1) & window.reported_zero_stock_days.eq(0)
        ).astype(int)
        window['snapshot_age_days'] = (origin - window.snapshot_date).dt.days.astype('Int64')
        for column in ['stock_at_origin', 'observed_sales_units', 'observed_receipts_units', 'reported_zero_stock_days']:
            window[column] = window[column].astype('Int64')
        window['origin_date'] = origin
        window['window_start'] = start
        window['window_end'] = end
        windows.append(window)
    return pd.concat(windows, ignore_index=True), first_test_date

def easter(y):
    a=y%19; b=y//100; c=y%100; d=b//4; e=b%4; f=(b+8)//25; g=(b-f+1)//3
    h=(19*a+b-d-g+15)%30; i=c//4; k=c%4; l=(32+2*e+2*i-h-k)%7; m=(a+11*h+22*l)//451
    n=h+l-7*m+114
    return date(y,n//31,n%31+1)

def holidays(y):
    fixed={(1,1):'New Year',(1,6):'Epiphany',(5,1):'Labour Day',(5,3):'Constitution Day',(8,15):'Assumption Day',(11,1):'All Saints Day',(11,11):'Independence Day',(12,25):'Christmas Day',(12,26):'Second Day of Christmas'}
    if y>=2025: fixed[(12,24)]='Christmas Eve'
    result={date(y,m,d):n for (m,d),n in fixed.items()}
    e=easter(y)
    result.update({e:'Easter Sunday',e+timedelta(days=1):'Easter Monday',e+timedelta(days=49):'Pentecost',e+timedelta(days=60):'Corpus Christi'})
    return result

def run(path,out,region=None,channel=None,future=90):
    df, rejected, source_rows = clean_source(path)
    if region: df=df[df.region.str.casefold()==region.casefold()]
    if channel: df=df[df.channel.str.casefold()==channel.casefold()]
    if df.empty: raise ValueError('No records match selected region/channel')
    df=df.rename(columns={'sku':'product_id','price_unit':'selling_price','units_sold':'quantity_sold','delivered_qty':'quantity_received','delivery_days':'observed_delivery_days','stock_available':'reported_stock_units'})
    if df.duplicated(KEY+['date']).any(): raise ValueError('Duplicate product/region/channel/date records; audit source grain before aggregating stock snapshots')
    df['product_name']=df.brand+' | '+df.category+' | '+df.product_id
    cutoff=df.date.max(); pieces=[]
    for _, g in df.groupby(KEY,sort=False):
        g=g.sort_values('date').set_index('date'); s=g.quantity_sold
        # Exact calendar-day lags; absent observations stay missing, not zero.
        for lag in (1,7): g[f'sales_lag_{lag}']=s.reindex(g.index-pd.Timedelta(days=lag)).to_numpy()
        for w in (7,30):
            r=s.rolling(f'{w}D',closed='left',min_periods=3 if w==7 else 7)
            g[f'rolling_avg_{w}']=r.mean()
            g[f'observed_days_{w}']=s.rolling(f'{w}D',closed='left',min_periods=0).count().astype(int)
        g['rolling_std_30']=s.rolling('30D',closed='left',min_periods=7).std()
        # Historical lead-time estimate only; current row not used.
        g['lead_time_days']=g.observed_delivery_days.rolling('90D',closed='left',min_periods=3).median().fillna(3).clip(lower=1).apply(np.ceil).astype(int)
        g['lead_time_source']=np.where(g.observed_delivery_days.rolling('90D',closed='left',min_periods=3).count()>=3,'historical_median','assumed_3_days')
        in_stock_sales = s.where(g.reported_stock_units.gt(0))
        demand_window = in_stock_sales.rolling('30D', closed='left', min_periods=7)
        g['demand_avg_30'] = demand_window.mean()
        g['demand_std_30'] = demand_window.std()
        g['safety_stock']=np.ceil(1.645*g.demand_std_30*np.sqrt(g.lead_time_days))
        g['reorder_level']=np.ceil(g.demand_avg_30*g.lead_time_days+g.safety_stock)
        g['stock_coverage_days']=g.reported_stock_units/g.demand_avg_30.where(g.demand_avg_30>0)
        g['stock_available_flag']=(g.reported_stock_units>0).astype(int)
        g['potential_stock_constraint']=(g.reported_stock_units==0).astype(int)
        g['review_period_days']=REVIEW_DAYS; g['service_level_target']=0.95
        pieces.append(g.reset_index())
    df=pd.concat(pieces,ignore_index=True).sort_values(KEY+['date'])
    df['is_latest_snapshot'] = ~df.duplicated(KEY, keep='last')
    latest = df.loc[df.is_latest_snapshot]
    backtest, first_test_date = make_backtest(df, cutoff)
    cal=pd.DataFrame({'date':pd.date_range(df.date.min(),cutoff+pd.Timedelta(days=future))})
    h={d:n for y in cal.date.dt.year.unique() for d,n in holidays(int(y)).items()}
    cal['day_of_week'] = cal.date.dt.day_name()
    cal['is_weekend'] = cal.date.dt.day_of_week.ge(5).astype(int)
    cal['holiday_name']=cal.date.dt.date.map(h).fillna(''); cal['is_holiday']=cal.holiday_name.ne('').astype(int)
    cal['month']=cal.date.dt.month; cal['season']=cal.month.map({12:'Winter',1:'Winter',2:'Winter',3:'Spring',4:'Spring',5:'Spring',6:'Summer',7:'Summer',8:'Summer',9:'Autumn',10:'Autumn',11:'Autumn'})
    cal['event_type']=np.where(cal.is_holiday==1,'public_holiday',np.where(cal.is_weekend==1,'weekend','normal'))
    cal['period']=np.where(cal.date<=cutoff,'historical','future')
    cal['split'] = np.select(
        [cal.date.gt(cutoff), cal.date.ge(first_test_date)],
        ['future', 'test'],
        default='train',
    )
    promo=df.groupby('date').promotion_flag.max(); cal['observed_promotion_any']=cal.date.map(promo).astype('Int64')
    # Future promotions are explicitly unknown until a manager supplies a plan.
    cal['planned_promotion']=pd.Series(pd.NA,index=cal.index,dtype='Int64')
    cal['calendar_country']='Poland'
    sales_cols=['date']+KEY+['product_name','brand','segment','category','pack_type','quantity_sold','selling_price','promotion_flag','sales_lag_1','sales_lag_7','rolling_avg_7','rolling_avg_30','rolling_std_30','observed_days_7','observed_days_30']
    inv_cols=['date']+KEY+['reported_stock_units','quantity_received','observed_delivery_days','lead_time_days','lead_time_source','stock_available_flag','potential_stock_constraint','demand_avg_30','demand_std_30','safety_stock','reorder_level','stock_coverage_days','review_period_days','service_level_target','is_latest_snapshot']
    out=Path(out); out.mkdir(parents=True,exist_ok=True)
    df[sales_cols].to_csv(out/'sales.csv',index=False,date_format='%Y-%m-%d')
    df[inv_cols].assign(current_stock=lambda x:x.reported_stock_units).to_csv(out/'inventory.csv',index=False,date_format='%Y-%m-%d')
    cal.to_csv(out/'calendar.csv',index=False,date_format='%Y-%m-%d')
    backtest.to_csv(out/'backtest.csv',index=False,date_format='%Y-%m-%d')
    rejected.to_csv(out/'rejected_rows.csv',index=False)
    report = {
        'source_rows': source_rows,
        'rejected_rows': len(rejected),
        'selected_rows': len(df),
        'products': int(df.product_id.nunique()),
        'series': len(latest),
        'first_date': df.date.min().date().isoformat(),
        'as_of_date': cutoff.date().isoformat(),
        'calendar_rows': len(cal),
        'future_calendar_days': future,
        'rows_with_reported_zero_stock': int(df.potential_stock_constraint.sum()),
        'missing_series_days': int(
            ((cutoff - df.groupby(KEY).date.min()).dt.days + 1).sum() - len(df)
        ),
        'stale_latest_snapshots': int(latest.date.lt(cutoff).sum()),
        'test_start': first_test_date.date().isoformat(),
        'test_end': cutoff.date().isoformat(),
        'backtest_windows_per_series': TEST_WINDOWS,
        'backtest_rows': len(backtest),
        'complete_sales_windows': int(backtest.complete_sales_window.sum()),
        'complete_in_stock_windows': int(backtest.complete_in_stock_window.sum()),
        'source': 'Kaggle Beata Faron FMCG Daily Sales 2022–2024 (synthetic)',
        'assumptions': [
            'The inventory grain is SKU, region, and channel. Pack type is a daily attribute.',
            'Reported stock is a snapshot proxy with unknown timing. Treat receipts as historical outcomes.',
            'Zero reported stock flags potentially constrained sales. Lost demand is unknown.',
            'Missing observations stay missing. Rolling features exclude the current date.',
            'Demand averages and safety stock use prior observations with positive reported stock.',
            'Lead time defaults to 3 days. Reorder levels assume a 95% service target and independent daily demand.',
            'The calendar uses Polish public holidays. Future promotion plans are unknown.',
            'Historical forecasts may use observations only through their forecast origin. Future realized promotions, sales, deliveries, and stock are outcomes.',
        ],
    }
    (out/'data_quality.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__); p.add_argument('input'); p.add_argument('--out',default='stocksense_data'); p.add_argument('--region'); p.add_argument('--channel'); p.add_argument('--future-days',type=int,default=90); a=p.parse_args()
    if a.future_days<1: p.error('--future-days must be positive')
    run(a.input,a.out,a.region,a.channel,a.future_days)
