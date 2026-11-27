import React from 'react';
import { n0, pct, sum } from '../utils/format';
import { ProductCell } from '../components/Badges';

export function HistoryView({ decisions, products, onPick, onNavigate }) {
  const reversed = [...decisions].reverse();
  const acc = [...products].sort((a, b) => a.m.reliability - b.m.reliability);
  const appr = decisions.filter((x) => x.action === 'Approved').length;
  const chg = decisions.filter((x) => x.action === 'Changed').length;
  const rej = decisions.filter((x) => x.action === 'Rejected').length;
  const byId = (id) => products.find((p) => p.id === id);

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head">
          <h2>Your decisions</h2>
          <span className="sub">
            Every recommendation you approved, changed or rejected, with what was suggested.
          </span>
        </div>

        <div className="stat-line">
          <div>
            <b>{appr}</b>approved as suggested
          </div>
          <div>
            <b>{chg}</b>changed
          </div>
          <div>
            <b>{rej}</b>rejected
          </div>
        </div>

        {reversed.length ? (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th className="l">Product</th>
                  <th>Suggested</th>
                  <th>Your decision</th>
                  <th>Ordered</th>
                  <th className="l">Note</th>
                </tr>
              </thead>
              <tbody>
                {reversed.map((x, idx) => {
                  const p = byId(x.id);
                  if (!p) return null;
                  return (
                    <tr key={`${x.id}-${idx}`} onClick={() => onPick(p.id)}>
                      <td>{x.time}</td>
                      <td className="l">
                        <ProductCell product={p} />
                      </td>
                      <td>{x.suggested}</td>
                      <td>
                        <span
                          className={`badge ${
                            x.action === 'Rejected'
                              ? 's-urgent'
                              : x.action === 'Changed'
                                ? 's-order'
                                : 's-healthy'
                          }`}
                        >
                          {x.action}
                        </span>
                      </td>
                      <td>{x.final || '–'}</td>
                      <td style={{ whiteSpace: 'normal', textAlign: 'left' }}>{x.reason || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <b>No decisions yet today</b>
            Review a recommendation in the decision centre and it will be logged here.
            <br />
            <br />
            <button
              className="btn btn-go btn-sm"
              type="button"
              onClick={() => onNavigate('overview')}
            >
              Review recommendations
            </button>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>How accurate were the forecasts?</h2>
          <span className="sub">
            Each product&apos;s forecast for the last 14 days, compared with what actually sold.
          </span>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Forecast</th>
                <th>Actually sold</th>
                <th>Average error</th>
                <th>Reliability</th>
              </tr>
            </thead>
            <tbody>
              {acc.map((p) => (
                <tr key={p.id} onClick={() => onPick(p.id)}>
                  <td>
                    <ProductCell product={p} />
                  </td>
                  <td>{n0(sum(p.m.btPred))}</td>
                  <td>{n0(sum(p.sales.slice(-14)))}</td>
                  <td>{pct(p.m.wape)}</td>
                  <td>
                    <span
                      className={`badge ${
                        p.m.reliability >= 80
                          ? 's-healthy'
                          : p.m.reliability >= 65
                            ? 's-order'
                            : 's-urgent'
                      }`}
                    >
                      {p.m.reliability}%
                    </span>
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
