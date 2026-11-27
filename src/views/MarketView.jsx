import React, { useMemo, useState } from 'react';
import { MARKET_CATALOG } from '../data/initialData';
import { pct, rup } from '../utils/format';
import { Icon } from '../components/Icon';

export function MarketView({ products, onAddMarketProduct, onNavigateToStock }) {
  const [category, setCategory] = useState('All');
  const [packCounts, setPackCounts] = useState({});

  const storeIds = useMemo(() => new Set(products.map((p) => p.id)), [products]);
  const categories = useMemo(
    () => ['All', ...new Set(MARKET_CATALOG.map((item) => item.cat))],
    []
  );

  const filtered = useMemo(
    () =>
      category === 'All'
        ? MARKET_CATALOG
        : MARKET_CATALOG.filter((item) => item.cat === category),
    [category]
  );

  const addedCount = MARKET_CATALOG.filter((item) => storeIds.has(item.id)).length;

  const getPacks = (id) => packCounts[id] ?? 2;

  return (
    <div className="col">
      <div className="kpis">
        <div className="kpi t-lav">
          <Icon name="storePlus" />
          <strong>{MARKET_CATALOG.length - addedCount}</strong>
          <span>New in market</span>
          <small>available to add to store</small>
        </div>
        <div className="kpi t-sage">
          <Icon name="check" />
          <strong>{addedCount}</strong>
          <span>Added to your store</span>
          <small>now tracked in forecasts</small>
        </div>
        <div className="kpi t-butter">
          <Icon name="trend" />
          <strong>
            {Math.round(
              (MARKET_CATALOG.reduce(
                (acc, x) => acc + (x.sellPrice - x.cost) / x.sellPrice,
                0
              ) /
                MARKET_CATALOG.length) *
                100
            )}
            %
          </strong>
          <span>Avg retail margin</span>
          <small>across market catalog</small>
        </div>
        <div className="kpi t-peach">
          <Icon name="spark" />
          <strong>+21%</strong>
          <span>Avg local demand lift</span>
          <small>trending neighborhood picks</small>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>New products available in market</h2>
          <span className="sub">
            Wholesale items trending nearby that fit your store&apos;s customer basket. Add any
            product to immediately start tracking its stock, demand forecast, and margin.
          </span>
        </div>

        <div className="toolbar" style={{ marginBottom: '16px' }}>
          <div className="seg" role="group" aria-label="Filter market products by category">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={category === cat}
                onClick={() => setCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="market-grid">
          {filtered.map((item) => {
            const isAdded = storeIds.has(item.id);
            const profit = item.sellPrice - item.cost;
            const margin = profit / item.sellPrice;
            const packs = getPacks(item.id);
            const initialUnits = packs * item.pack;

            return (
              <article key={item.id} className={`mcard${isAdded ? ' is-added' : ''}`}>
                <div className="mcard-head">
                  <span className="emo" aria-hidden="true">
                    {item.emo}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3>{item.name}</h3>
                    <span className="note">
                      {item.cat} · {item.supplier}
                    </span>
                  </div>
                  <span className="badge s-healthy">+{item.trendPct}% demand</span>
                </div>

                <p className="note" style={{ color: 'var(--ink)' }}>
                  <b>{item.demandSignal}:</b> {item.fitReason}
                </p>

                <div className="mcard-meta">
                  <div>
                    <span>Cost / Retail</span>
                    <b>
                      {rup(item.cost)} / {rup(item.sellPrice)}
                    </b>
                  </div>
                  <div>
                    <span>Profit margin</span>
                    <b style={{ color: 'var(--sage-700)' }}>
                      {rup(profit)} ({pct(margin)})
                    </b>
                  </div>
                  <div>
                    <span>Shelf life · Delivery</span>
                    <b>
                      {item.shelfLifeDays}d · {item.lead}d lead
                    </b>
                  </div>
                </div>

                <div className="mcard-foot">
                  {isAdded ? (
                    <>
                      <span className="badge s-healthy">In your store</span>
                      <button
                        className="btn btn-sm"
                        type="button"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => onNavigateToStock(item.id)}
                      >
                        View in stock
                      </button>
                    </>
                  ) : (
                    <>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '13px',
                          color: 'var(--ink-2)',
                        }}
                      >
                        Opening stock:
                        <select
                          className="select"
                          style={{ padding: '6px 30px 6px 10px', fontSize: '13px' }}
                          value={packs}
                          aria-label={`Opening packs for ${item.name}`}
                          onChange={(e) =>
                            setPackCounts((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                        >
                          {[1, 2, 3, 4].map((n) => (
                            <option key={n} value={n}>
                              {n * item.pack} {item.unit} ({n} pack{n > 1 ? 's' : ''})
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="btn btn-go btn-sm"
                        type="button"
                        style={{ marginLeft: 'auto' }}
                        onClick={() => onAddMarketProduct(item, initialUnits)}
                      >
                        <Icon name="storePlus" size={16} sw={2} />
                        Add to store ({rup(initialUnits * item.cost)})
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
