import React, { useState } from 'react';
import { EVENT_TYPES, TODAY, dateAt, iso } from '../data/initialData';
import { eventOn } from '../engine/forecast';
import { summarizeForecast } from '../services/shelfBuddy';
import { fmtD, n0, sum } from '../utils/format';
import { DowChart, LineForecastChart } from '../components/ForecastCharts';
import { Icon } from '../components/Icon';
import { RichText } from '../components/RichText';

function ForecastSummary({ product, products, events, rows }) {
  const [scope, setScope] = useState('product');
  // Cached per product/store and invalidated when events or stock data change.
  const [cache, setCache] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const todayIso = iso(TODAY);
  const upcomingEvents = events
    .filter((e) => e.end >= todayIso)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 6);
  const key = scope === 'store' ? 'store' : product.id;
  const stamp = JSON.stringify([events.length, products.map((x) => [x.id, x.stock, x.onOrder])]);
  const cached = cache[key]?.stamp === stamp ? cache[key] : null;

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const text = await summarizeForecast({ scope, product, products, rows, upcomingEvents });
      const time = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      setCache((c) => ({ ...c, [key]: { text, stamp, time } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="panel fc-summary" aria-labelledby="fcSumTitle">
      <div className="panel-head">
        <h2 id="fcSumTitle">
          <Icon name="spark" size={19} sw={2} /> Forecast summary
        </h2>
        <span className="sub">Shelf Buddy turns the numbers into a short, plain-English briefing.</span>
        <div className="end">
          <div className="seg" role="group" aria-label="Summary scope">
            <button type="button" aria-pressed={scope === 'product'} onClick={() => { setScope('product'); setError(''); }}>
              {product.name}
            </button>
            <button type="button" aria-pressed={scope === 'store'} onClick={() => { setScope('store'); setError(''); }}>
              Whole store
            </button>
          </div>
          <button className="btn btn-go btn-sm" type="button" disabled={loading} onClick={generate}>
            <Icon name="spark" size={16} sw={2} />
            {loading ? 'Summarising…' : cached ? 'Regenerate' : 'Generate summary'}
          </button>
        </div>
      </div>

      {loading && !cached && <div className="fc-sum-loading" role="status">Reading the forecast…</div>}
      {error && <div className="ai-err">{error}</div>}
      {cached ? (
        <>
          <RichText className="ai-reply fc-sum-text" text={cached.text} />
          <p className="note fc-sum-meta">
            Generated at {cached.time} from the forecast shown on this page. AI summaries can make
            mistakes; check the numbers below before ordering.
          </p>
        </>
      ) : (
        !loading && !error && (
          <p className="note">
            {scope === 'store'
              ? `Get a quick briefing on all ${products.length} products: what's rising, what may run out and what to order.`
              : `Get a quick briefing on ${product.name}: next week's demand, busy days, events and risks.`}
          </p>
        )
      )}
    </section>
  );
}

export function ForecastView({ products, events, fcProd, onChangeFcProd }) {
  const p = products.find((x) => x.id === fcProd) || products[0];
  const m = p.m;
  const rows = Array.from({ length: 14 }, (_, h) => {
    const d = dateAt(h);
    return { d, v: m.fc[h], e: eventOn(d, events) };
  });

  const trendPct = Math.round(m.model.trend * 700);
  const trendStr = trendPct === 0 ? '0' : (trendPct > 0 ? '+' : '−') + Math.abs(trendPct);
  const eventTypesWithUplift = Object.keys(EVENT_TYPES).filter((t) => m.model.uplift[t]);

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head">
          <h2>Demand forecast</h2>
          <div className="end">
            <label className="sr" htmlFor="fcProd">
              Product
            </label>
            <select
              className="select"
              id="fcProd"
              value={p.id}
              onChange={(e) => onChangeFcProd(e.target.value)}
            >
              {products.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="stat-line">
          <div>
            <b>{n0(sum(m.fc.slice(0, 7)))}</b>expected in the next 7 days
          </div>
          <div>
            <b>{n0(sum(p.sales.slice(-7)))}</b>sold in the last 7 days
          </div>
          <div>
            <b>{trendStr}%</b>weekly trend
          </div>
          <div>
            <b>{m.reliability}%</b>reliability
          </div>
        </div>

        <div className="legend">
          <span>
            <i style={{ background: '#7DB04C' }} />
            Actual sales
          </span>
          <span>
            <i style={{ background: '#64579F' }} />
            Forecast
          </span>
          <span>
            <i style={{ background: '#DCD5F2' }} />
            Likely range (8 in 10 days)
          </span>
          <span>
            <i style={{ background: '#FBE6DA' }} />
            Calendar event
          </span>
        </div>

        <div className="chart">
          <LineForecastChart product={p} events={events} />
        </div>
      </section>

      <ForecastSummary product={p} products={products} events={events} rows={rows} />

      <div className="two">
        <section className="panel">
          <div className="panel-head">
            <h2>Weekly pattern</h2>
            <span className="sub">How each weekday compares with an average day.</span>
          </div>
          <DowChart product={p} />
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Event effects learned</h2>
            <span className="sub">Measured from past events in your sales history.</span>
          </div>
          {eventTypesWithUplift.length > 0 ? (
            eventTypesWithUplift.map((t) => {
              const u = m.model.uplift[t];
              return (
                <div key={t} className="set-row" style={{ padding: '9px 0' }}>
                  <span>
                    {EVENT_TYPES[t].label}
                    <p>
                      {[...m.model.upliftInfo[t].names].join(', ')} · {m.model.upliftInfo[t].days}{' '}
                      days observed
                    </p>
                  </span>
                  <b
                    style={{
                      fontFamily: 'var(--display)',
                      fontSize: '18px',
                      color: u > 1.1 ? 'var(--sage-700)' : 'var(--ink-2)',
                    }}
                  >
                    {u >= 1 ? '+' : '−'}
                    {Math.abs(Math.round((u - 1) * 100))}%
                  </b>
                </div>
              );
            })
          ) : (
            <p className="note">No past events yet.</p>
          )}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>Next 14 days</h2>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th>Expected sales</th>
                <th>Likely range</th>
                <th>Event</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.d.toISOString()} style={{ cursor: 'default' }}>
                  <td>{fmtD(r.d)}</td>
                  <td>
                    <b>{n0(r.v)}</b>
                  </td>
                  <td>
                    {n0(Math.max(0, r.v - 1.28 * m.sigma))}–{n0(r.v + 1.28 * m.sigma)}
                  </td>
                  <td>
                    {r.e ? (
                      <span className="badge s-urgent">{r.e.name}</span>
                    ) : (
                      <span className="note">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
