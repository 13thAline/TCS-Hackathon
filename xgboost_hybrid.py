#!/usr/bin/env python3
"""StAnD seven-day FMCG forecasting benchmark. Run: python xgboost_hybrid.py --data stocksense_data"""
import argparse, json, os
from pathlib import Path
import numpy as np
import pandas as pd
import xgboost as xgb

H=7
KEY=['product_id','region','channel']
CAT=KEY+['category','brand']

def read(data):
    s=pd.read_csv(data/'sales.csv'); i=pd.read_csv(data/'inventory.csv'); c=pd.read_csv(data/'calendar.csv')
    for f in (s,i,c):
        f.columns=f.columns.str.strip().str.lower(); f['date']=pd.to_datetime(f.date,errors='raise').dt.normalize()
    for f in (s,i):
        for k in KEY:
            if k not in f:
                if k=='product_id' and 'sku' in f: f[k]=f.sku
                elif k=='product_id': raise ValueError('product_id or sku required')
                else: f[k]='all'
            if f[k].isna().any(): raise ValueError(f'Missing {k}')
            f[k]=f[k].astype(str)
        if f.duplicated(KEY+['date']).any(): raise ValueError('Duplicate product/location/day; inspect source before aggregation')
    for k in ['category','brand']:
        if k not in s: s[k]='unknown'
        s[k]=s[k].fillna('unknown').astype(str)
    s=s.rename(columns={a:b for a,b in {'units_sold':'quantity_sold','price_unit':'selling_price','promotion':'promotion_flag'}.items() if a in s and b not in s})
    for col in ['quantity_sold','selling_price','promotion_flag']:
        if col not in s:
            if col=='quantity_sold': raise ValueError('sales.csv needs quantity_sold')
            s[col]=np.nan
        s[col]=pd.to_numeric(s[col],errors='raise')
        if (s[col].dropna()<0).any() or np.isinf(s[col]).any(): raise ValueError(f'Invalid {col}')
    if s.quantity_sold.isna().any(): raise ValueError('Missing sales target; inspect source')
    if c.date.duplicated().any(): raise ValueError('Duplicate calendar dates')
    if 'is_holiday' not in c: raise ValueError('calendar.csv needs is_holiday')
    c['is_holiday']=pd.to_numeric(c.is_holiday,errors='raise')
    if not c.is_holiday.isin([0,1]).all(): raise ValueError('Calendar is_holiday must be 0 or 1')
    return s,i,c.set_index('date').sort_index()

def make_examples(s,c,train_end,val_end,end,stride,known_promos=False):
    start=s.date.min(); parts=[]
    # Fixed forecast origins: every 7 days, plus last origin for future deployment.
    val_orig=pd.date_range(train_end,val_end-pd.Timedelta(days=H),freq=f'{H}D')
    test_orig=pd.date_range(val_end,end-pd.Timedelta(days=H),freq=f'{H}D')
    for key,g in s.groupby(KEY,sort=False):
        g=g.sort_values('date').set_index('date'); idx=pd.date_range(g.index.min(),end)
        g=g.reindex(idx); y=g.quantity_sold; price=g.selling_price.ffill(); promo=g.promotion_flag
        f=pd.DataFrame(index=idx)
        for k,v in zip(KEY,key): f[k]=v
        for k in ['category','brand']: f[k]=g[k].ffill().fillna('unknown')
        f['origin']=idx
        for lag in [0,1,2,6,7,13,14,20,21,27,28]: f[f'origin_lag_{lag}']=y.shift(lag)
        for w in [7,14,28]:
            r=y.rolling(w,min_periods=3); f[f'mean_{w}']=r.mean(); f[f'std_{w}']=r.std(); f[f'count_{w}']=y.rolling(w,min_periods=1).count()
        f['trend_7_28']=f.mean_7/(f.mean_28+1e-6)
        f['last_price']=price; f['promo_rate_7']=promo.rolling(7,min_periods=1).mean()
        f['last_promo']=promo; f['days_since_sale_observed']=(pd.Series(idx,index=idx)-pd.Series(idx,index=idx).where(y.notna()).ffill()).dt.days
        # Training and deployment both use information available at end of origin day.
        eligible=f.mean_7.notna() & (f.days_since_sale_observed<=7)
        for h in range(1,H+1):
            td=idx+pd.Timedelta(days=h)
            train=(td<=train_end) & (((idx-start).days%stride)==0)
            val=idx.isin(val_orig); test=idx.isin(test_orig); future=idx==end
            sel=eligible & (train|val|test|future)
            if not sel.any(): continue
            q=f.loc[sel].copy(); q['target_date']=td[sel]; q['horizon']=h
            q['split']=np.select([train[sel],val[sel],test[sel]],['train','validation','test'],default='future')
            q['actual']=y.shift(-h).loc[sel].to_numpy()
            q['target_weekday']=q.target_date.dt.day_of_week; q['target_month']=q.target_date.dt.month
            q['is_weekend']=(q.target_weekday>=5).astype(int)
            q['is_holiday']=q.target_date.map(c.is_holiday)
            q['month_sin']=np.sin(2*np.pi*q.target_month/12); q['month_cos']=np.cos(2*np.pi*q.target_month/12)
            # Same weekday as target, always at or before origin for horizons 1–7.
            vals=np.column_stack([y.shift(7*j-h).loc[sel].to_numpy() for j in range(1,5)])
            weights=np.array([4,3,2,1]); valid=np.isfinite(vals); den=(valid*weights).sum(axis=1)
            q['weekday_avg']=np.divide(np.nansum(vals*weights,axis=1),den,out=np.full(len(q),np.nan),where=den>0)
            q['seasonal_naive']=pd.Series(vals[:,0],index=q.index).fillna(q.weekday_avg).fillna(q.mean_7)
            q['manual_base']=0.6*q.weekday_avg.fillna(q.mean_7)+0.4*q.mean_7
            if known_promos:
                # Explicit opt-in: historical promotions assumed planned and known in advance.
                q['target_promo']=promo.shift(-h).loc[sel].to_numpy()
                if 'planned_promotion' in c:
                    m=q.split.eq('future'); q.loc[m,'target_promo']=q.loc[m,'target_date'].map(pd.to_numeric(c.planned_promotion,errors='coerce'))
            parts.append(q.loc[q.split.eq('future')|q.actual.notna()].reset_index(drop=True))
    if not parts: raise ValueError('Not enough history')
    x=pd.concat(parts,ignore_index=True)
    if x.is_holiday.isna().any(): raise ValueError('Calendar must cover all forecast target dates, including seven future days')
    return x

def event_adjust(x):
    # Ratios learned only from training; no holdout values used.
    train=x[x.split.eq('train')]; factors={}
    for name in ['is_holiday']+(['target_promo'] if 'target_promo' in x else []):
        t=train[train[name].eq(1)]; n=train[train[name].eq(0)]
        if len(t)>=30 and len(n)>=30 and t.manual_base.sum()>0 and n.actual.sum()>0:
            raw=(t.actual.sum()/t.manual_base.sum())/(n.actual.sum()/max(n.manual_base.sum(),1e-6))
            factors[name]=float(np.clip(raw,.5,2.5))
        else: factors[name]=1.0
    x['manual']=x.manual_base
    for k,v in factors.items(): x.loc[x[k].eq(1),'manual']*=v
    return factors

def metrics(y,p):
    y=np.asarray(y,float); p=np.asarray(p,float); err=p-y; den=np.abs(y).sum()
    return {'rows':len(y),'MAE':float(np.mean(np.abs(err))), 'RMSE':float(np.sqrt(np.mean(err**2))), 'WAPE_pct':float(100*np.abs(err).sum()/den) if den else None,'bias_pct':float(100*err.sum()/den) if den else None,'R2':float(1-(err**2).sum()/((y-y.mean())**2).sum()) if np.var(y)>0 else None}

def run(data,out,holdout=42,stride=2,known_promos=False,threads=4,device='cpu'):
    data=Path(data); out=Path(out); out.mkdir(parents=True,exist_ok=True)
    if holdout<7 or holdout%7 or stride<1: raise ValueError('holdout must be positive multiple of 7; stride >=1')
    s,i,c=read(data); end=s.date.max(); val_end=end-pd.Timedelta(days=holdout); train_end=val_end-pd.Timedelta(days=holdout)
    if (train_end-s.date.min()).days<35: raise ValueError('Need at least 35 training days plus two holdout windows; reduce --holdout-days')
    print(f'Train through {train_end.date()} | validation through {val_end.date()} | test through {end.date()}',flush=True)
    x=make_examples(s,c,train_end,val_end,end,stride,known_promos)
    masks={k:x.split.eq(k) for k in ['train','validation','test','future']}
    if not all(m.any() for m in masks.values()): raise ValueError('At least one split is empty')
    factors=event_adjust(x)
    enc={}
    for k in CAT:
        enc[k]={v:j for j,v in enumerate(sorted(x.loc[masks['train'],k].unique()))}
        x[k+'_code']=x[k].map(enc[k]).fillna(-1).astype('int32')
    exclude=set(CAT+['origin','target_date','split','actual','seasonal_naive','manual_base','manual'])
    features=[k for k in x.columns if k not in exclude]; cat_features=[k+'_code' for k in CAT]
    X=x[features].astype('float32'); y=x.actual
    # Numeric category codes are stable across all splits and simple to reproduce in JS.
    # Use MAE as both training objective and validation criterion.
    model=xgb.XGBRegressor(objective='reg:absoluteerror',eval_metric='mae',n_estimators=700,learning_rate=.05,max_depth=6,min_child_weight=10,subsample=.85,colsample_bytree=.9,reg_lambda=2,random_state=42,n_jobs=threads,tree_method='hist',device=device,early_stopping_rounds=35)
    model.fit(X.loc[masks['train']],y[masks['train']],eval_set=[(X.loc[masks['validation']],y[masks['validation']])],verbose=False)
    for split in ['validation','test','future']:
        m=masks[split]; x.loc[m,'xgboost']=np.maximum(0,model.predict(X.loc[m]))
    v=x[masks['validation']]; weights=np.linspace(0,1,101); errors=[np.abs(v.actual-(w*v.xgboost+(1-w)*v.manual)).sum() for w in weights]; alpha=float(weights[np.argmin(errors)])
    x['hybrid']=alpha*x.xgboost+(1-alpha)*x.manual
    models=['seasonal_naive','manual','xgboost','hybrid']; rows=[]
    for split in ['validation','test']:
        a=x[masks[split]]
        for name in models: rows.append({'split':split,'model':name,**metrics(a.actual,a[name])})
    scores=pd.DataFrame(rows); scores.to_csv(out/'metrics.csv',index=False); print(scores.to_string(index=False),flush=True)
    keep=KEY+['category','origin','target_date','horizon','actual']+models
    test=x[masks['test']]; test[keep].to_csv(out/'test_predictions.csv',index=False)
    per=[]
    for key,g in test.groupby(KEY):
        for name in models: per.append({**dict(zip(KEY,key)),'model':name,**metrics(g.actual,g[name])})
    pd.DataFrame(per).to_csv(out/'per_product_metrics.csv',index=False)
    byh=[]
    for h,g in test.groupby('horizon'):
        for name in models: byh.append({'horizon':h,'model':name,**metrics(g.actual,g[name])})
    pd.DataFrame(byh).to_csv(out/'per_horizon_metrics.csv',index=False)
    future=x[masks['future']].copy(); future[keep].to_csv(out/'future_forecast.csv',index=False)
    best=model.get_booster()[:model.best_iteration+1]
    gain=best.get_score(importance_type='gain')
    imp=pd.DataFrame({'feature':features,'gain':[gain.get(f,0) for f in features]}).sort_values('gain',ascending=False); imp.to_csv(out/'feature_importance.csv',index=False)
    best.save_model(str(out/'xgboost_model.json'))
    (out/'xgboost_tree_dump.json').write_text('['+','.join(best.get_dump(dump_format='json'))+']')
    # Weekly totals only for series/origins with all seven actual days present.
    weekly=test.groupby(KEY+['origin']).agg(n=('actual','size'),**{m:(m,'sum') for m in ['actual']+models}).reset_index()
    weekly=weekly[weekly.n.eq(H)]
    if len(weekly):
        pd.DataFrame([{'model':m,**metrics(weekly.actual,weekly[m])} for m in models]).to_csv(out/'weekly_metrics.csv',index=False)
    # Use inventory only for recommendations; forecast horizon exactly seven days.
    sums=future.groupby(KEY,as_index=False).agg(forecast_7d=('hybrid','sum'),forecast_days=('horizon','count'),recent_daily_mean=('mean_7','first'))
    inv=i[i.date<=end].sort_values('date').drop_duplicates(KEY,keep='last').rename(columns={'date':'inventory_date'})
    rec=sums.merge(inv,on=KEY,how='left',validate='one_to_one'); rec['inventory_age_days']=(end-rec.inventory_date).dt.days
    stockcol=next((k for k in ['current_stock','reported_stock_units','stock_available'] if k in rec),None)
    if stockcol:
        stock=pd.to_numeric(rec[stockcol],errors='coerce'); ss=pd.to_numeric(rec['safety_stock'],errors='coerce') if 'safety_stock' in rec else pd.Series(np.nan,index=rec.index)
        lead=pd.to_numeric(rec['lead_time_days'],errors='coerce') if 'lead_time_days' in rec else pd.Series(np.nan,index=rec.index)
        # Illustrative 7-day protection period; if lead exceeds horizon, do not claim sufficient coverage.
        rec['order_qty_7d']=np.ceil((rec.forecast_7d+ss-stock).clip(lower=0)).where(rec.inventory_age_days.eq(0)&rec.forecast_days.eq(H)&lead.between(0,H))
        rec['stock_coverage_days']=stock/rec.recent_daily_mean.replace(0,np.nan)
        rec['pre_delivery_risk_flag']=np.where(rec.inventory_age_days.eq(0)&lead.notna()&rec.stock_coverage_days.notna(),np.where(rec.stock_coverage_days<=lead,'review_urgently','not_flagged'),'unknown')
    rec.to_csv(out/'replenishment_7d.csv',index=False)
    # Coverage reports distinguish observed test rows from rows that have enough origin history.
    expected=s[s.date>val_end]; all_series=s[KEY].drop_duplicates(); tested=test[KEY].drop_duplicates(); forecasted=future[KEY].drop_duplicates()
    missing=all_series.merge(tested,on=KEY,how='left',indicator=True).query("_merge=='left_only'").drop(columns='_merge'); missing.to_csv(out/'untested_series.csv',index=False)
    nofuture=all_series.merge(forecasted,on=KEY,how='left',indicator=True).query("_merge=='left_only'").drop(columns='_merge'); nofuture.to_csv(out/'unforecasted_series.csv',index=False)
    report={'xgboost_weight':alpha,'manual_weight':1-alpha,'manual_event_factors':factors,'train_end':str(train_end.date()),'validation_end':str(val_end.date()),'test_end':str(end.date()),'best_iteration_zero_based':int(model.best_iteration),'trees_exported':int(model.best_iteration+1),'observed_test_rows':len(expected),'scored_test_rows':len(test),'all_series':len(all_series),'tested_series':len(tested),'future_series':len(forecasted),'known_promotions_assumption':known_promos,'features':features,'category_encodings':enc,'notes':['Seven-day fixed-origin forecasts; validation and test origin advances weekly, using newly observed history only at next origin.','Weights and early stopping use validation only. Test never used for model selection.','Target is recorded sales, not latent demand; stock-out constrained sales can underestimate demand.','Forecast model fitted on training only; future forecasts use frozen benchmark model, not a refit.','Unknown future promotions are excluded by default. If opted in, historical target promotions are assumed known at forecast origin.','Illustrative order quantity uses a fixed seven-day protection period inclusive of lead time, no outstanding orders or backorders; stale or incomplete inventory yields no quantity.','XGBoost training is offline; JSON contains best-iteration trees. Browser inference requires a matching feature builder and tree runtime; not included.']}
    (out/'report.json').write_text(json.dumps(report,indent=2,allow_nan=False)); print(f'Hybrid weight: {alpha:.2f} | scored {len(test)}/{len(expected)} observed test rows | outputs: {out}',flush=True)
    return scores

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--data',default='stocksense_data'); p.add_argument('--out',default='xgboost_results'); p.add_argument('--holdout-days',type=int,default=42); p.add_argument('--stride',type=int,default=2); p.add_argument('--known-promotions',action='store_true'); p.add_argument('--threads',type=int,default=min(4,os.cpu_count() or 1)); p.add_argument('--device',choices=['cpu','cuda'],default='cpu'); a=p.parse_args(); run(a.data,a.out,a.holdout_days,a.stride,a.known_promotions,a.threads,a.device)
