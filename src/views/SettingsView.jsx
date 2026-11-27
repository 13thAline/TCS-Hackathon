import React from 'react';
import { clamp, rup } from '../utils/format';
import { ProductCell } from '../components/Badges';

const SERVICE_CHOICES = [
  [0.9, 'Lean', 'Smaller orders, less cash tied up. Expect a gap on 1 day in 10.'],
  [0.95, 'Balanced', 'Recommended for most shops. Expect a gap on 1 day in 20.'],
  [0.98, 'Safe', 'Rarely run out, but more stock on the shelf.'],
];

export function SettingsView({
  settings,
  products,
  onUpdateService,
  onUpdateReview,
  onUpdateExcess,
  onUpdateLead,
  onUpdatePack,
}) {
  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head">
          <h2>How cautious should orders be?</h2>
          <span className="sub">Sets the size of the safety buffer added to every order.</span>
        </div>
        <div className="choice">
          {SERVICE_CHOICES.map(([v, title, desc]) => (
            <button
              key={v}
              type="button"
              aria-pressed={settings.service === v}
              onClick={() => onUpdateService(v)}
            >
              <b>{title}</b>
              <span>{desc}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Ordering rhythm</h2>
        </div>

        <div className="set-row">
          <span>
            <b>Days between orders</b>
            <p>Each order covers sales until the next one.</p>
          </span>
          <select
            className="select"
            id="setReview"
            value={settings.review}
            onChange={(e) => onUpdateReview(Number(e.target.value))}
          >
            {[3, 7, 14].map((v) => (
              <option key={v} value={v}>
                Every {v} days
              </option>
            ))}
          </select>
        </div>

        <div className="set-row" style={{ border: 0 }}>
          <span>
            <b>Count as too much stock after</b>
            <p>Products covering more days than this are flagged.</p>
          </span>
          <select
            className="select"
            id="setExcess"
            value={settings.excess}
            onChange={(e) => onUpdateExcess(Number(e.target.value))}
          >
            {[21, 30, 45].map((v) => (
              <option key={v} value={v}>
                {v} days
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Suppliers</h2>
          <span className="sub">Delivery time and pack size for each product.</span>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Delivery time (days)</th>
                <th>Pack size</th>
                <th>Cost per unit</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} style={{ cursor: 'default' }}>
                  <td>
                    <ProductCell product={p} />
                  </td>
                  <td>
                    <input
                      className="lt-input"
                      type="number"
                      min="1"
                      max="30"
                      value={p.lead}
                      aria-label={`Delivery days for ${p.name}`}
                      onChange={(e) =>
                        onUpdateLead(p.id, clamp(Math.round(Number(e.target.value) || 1), 1, 30))
                      }
                    />
                  </td>
                  <td>
                    <input
                      className="lt-input"
                      type="number"
                      min="1"
                      max="500"
                      value={p.pack}
                      aria-label={`Pack size for ${p.name}`}
                      onChange={(e) =>
                        onUpdatePack(p.id, clamp(Math.round(Number(e.target.value) || 1), 1, 500))
                      }
                    />
                  </td>
                  <td>{rup(p.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
