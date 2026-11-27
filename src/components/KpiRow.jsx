import React from 'react';
import { n0, rup, sum } from '../utils/format';
import { Icon } from './Icon';

export function KpiRow({ products, pending, settings, onNavigate, onFilterExcess }) {
  const countStatus = (s) => products.filter((p) => p.r.status === s).length;
  const val = sum(pending.map((p) => p.r.cost));

  return (
    <div className="kpis">
      <button className="kpi t-sage" type="button" onClick={() => onNavigate('stock')}>
        <Icon name="box" />
        <strong>{products.length}</strong>
        <span>Products tracked</span>
        <small>{n0(sum(products.map((p) => p.stock)))} units on shelves</small>
      </button>

      <button className="kpi t-peach" type="button" onClick={() => onNavigate('risk')}>
        <Icon name="alert" />
        <strong>{countStatus('urgent')}</strong>
        <span>Will run out soon</span>
        <small>before a delivery can arrive</small>
      </button>

      <button className="kpi t-lav" type="button" onClick={() => onNavigate('order')}>
        <Icon name="cart" />
        <strong>{pending.length}</strong>
        <span>To reorder</span>
        <small>{val ? 'about ' + rup(val) : 'all reviewed'}</small>
      </button>

      <button className="kpi t-butter" type="button" onClick={onFilterExcess}>
        <Icon name="layers" />
        <strong>{countStatus('excess')}</strong>
        <span>Too much stock</span>
        <small>over {settings.excess} days of sales</small>
      </button>
    </div>
  );
}
