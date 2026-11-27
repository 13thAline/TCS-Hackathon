import React from 'react';
import { STATUS, sortByRisk } from '../utils/format';
import { ActionTable } from '../components/ActionTable';
import { KpiRow } from '../components/KpiRow';

const FILTERS = ['all', 'urgent', 'order', 'healthy', 'excess'];

export function StockView({
  products,
  pending,
  decisions,
  offers,
  settings,
  selectedId,
  stockFilter,
  stockSort,
  onChangeFilter,
  onChangeSort,
  onPick,
  onOpenOffer,
  onNavigate,
  onFilterExcess,
}) {
  let list = [...products];
  if (stockFilter !== 'all') {
    list = list.filter((p) => p.r.status === stockFilter);
  }
  list.sort(
    stockSort === 'name'
      ? (a, b) => a.name.localeCompare(b.name)
      : stockSort === 'cover'
        ? (a, b) => a.r.cover - b.r.cover
        : sortByRisk
  );

  return (
    <div className="col">
      <KpiRow
        products={products}
        pending={pending}
        settings={settings}
        onNavigate={onNavigate}
        onFilterExcess={onFilterExcess}
      />

      <section className="panel">
        <div className="panel-head">
          <h2>My stock</h2>
          <div className="end">
            <label className="sr" htmlFor="stockSort">
              Sort
            </label>
            <select
              className="select"
              id="stockSort"
              value={stockSort}
              onChange={(e) => onChangeSort(e.target.value)}
            >
              <option value="status">Sort by urgency</option>
              <option value="cover">Sort by days left</option>
              <option value="name">Sort by name</option>
            </select>
          </div>
        </div>

        <div className="toolbar" style={{ marginBottom: '12px' }}>
          <div className="seg" role="group" aria-label="Filter by status">
            {FILTERS.map((k) => {
              const count =
                k === 'all' ? products.length : products.filter((p) => p.r.status === k).length;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={stockFilter === k}
                  onClick={() => onChangeFilter(k)}
                >
                  {k === 'all' ? 'All' : STATUS[k].label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <ActionTable
          list={list}
          selectedId={selectedId}
          decisions={decisions}
          offers={offers}
          onPick={onPick}
          onOpenOffer={onOpenOffer}
        />
      </section>
    </div>
  );
}
