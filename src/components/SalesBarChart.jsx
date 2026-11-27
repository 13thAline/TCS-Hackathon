import React, { useMemo, useRef, useState } from 'react';
import { TODAY, dateAt, iso } from '../data/initialData';
import { eventOn } from '../engine/forecast';
import { fmtD, n0, nice, sum, topBar } from '../utils/format';

export function SalesBarChart({
  products,
  events,
  chartProd,
  chartRange,
  onChangeProd,
  onChangeRange,
}) {
  const chartRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);

  const rows = useMemo(() => {
    const list =
      chartProd === 'all' ? products : products.filter((p) => p.id === chartProd);
    const out = [];
    const past = chartRange === 'next' ? 0 : chartRange === 'last' ? 14 : 7;
    const fut = chartRange === 'last' ? 0 : chartRange === 'next' ? 14 : 7;

    for (let k = past; k >= 1; k--) {
      const d = dateAt(-k);
      out.push({
        d,
        actual: sum(list.map((p) => p.sales[p.sales.length - k])),
        expected: sum(list.map((p) => p.m.btPred[14 - k])),
        future: false,
        event: eventOn(d, events),
      });
    }
    for (let h = 0; h < fut; h++) {
      const d = dateAt(h);
      out.push({
        d,
        actual: null,
        expected: sum(list.map((p) => p.m.fc[h])),
        future: true,
        event: eventOn(d, events),
      });
    }
    return out;
  }, [products, events, chartProd, chartRange]);

  const W = 700;
  const H = 270;
  const pl = 42;
  const pr = 6;
  const pt = 18;
  const pb = 46;

  const rawMax = Math.max(...rows.map((r) => Math.max(r.actual || 0, r.expected)), 1);
  const max = 4 * nice((rawMax * 1.05) / 4);
  const y = (v) => pt + (H - pt - pb) * (1 - v / max);
  const gw = (W - pl - pr) / rows.length;
  const bw = Math.min(20, gw * 0.3);

  const handleHitMove = (e, row) => {
    if (!chartRef.current) return;
    const box = chartRef.current.getBoundingClientRect();
    const hb = e.currentTarget.getBoundingClientRect();
    setTooltip({
      row,
      left: hb.left - box.left + hb.width / 2,
      top: hb.top - box.top + 4,
    });
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Sales and expected demand</h2>
        <div className="end">
          <label className="sr" htmlFor="chartProd">
            Product
          </label>
          <select
            className="select"
            id="chartProd"
            value={chartProd}
            onChange={(e) => onChangeProd(e.target.value)}
          >
            <option value="all">All products</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <label className="sr" htmlFor="chartRange">
            Period
          </label>
          <select
            className="select"
            id="chartRange"
            value={chartRange}
            onChange={(e) => onChangeRange(e.target.value)}
          >
            <option value="mix">Last 7 + next 7 days</option>
            <option value="next">Next 14 days</option>
            <option value="last">Last 14 days</option>
          </select>
        </div>
      </div>

      <div className="legend">
        <span>
          <i style={{ background: '#C7BDEA' }} />
          Expected demand
        </span>
        <span>
          <i style={{ background: '#B9DB90' }} />
          Actual sales
        </span>
        <span>
          <i style={{ background: '#FBE6DA', border: '1px solid #F2BFA3' }} />
          Calendar event
        </span>
      </div>

      <div
        className="chart"
        id="barChart"
        ref={chartRef}
        onMouseLeave={() => setTooltip(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Bar chart of actual sales and expected demand by day"
        >
          {[0, 1, 2, 3, 4].map((i) => {
            const v = (max * i) / 4;
            return (
              <g key={i}>
                <line
                  x1={pl}
                  x2={W - pr}
                  y1={y(v)}
                  y2={y(v)}
                  stroke="#E3E8D7"
                  strokeWidth={i ? undefined : '1.4'}
                />
                <text x={pl - 8} y={y(v) + 4} textAnchor="end">
                  {n0(v)}
                </text>
              </g>
            );
          })}

          {rows.map((r, i) => {
            const cx = pl + gw * i + gw / 2;
            const showForecastBg = r.future && (i === 0 || !rows[i - 1].future);
            const fx = pl + gw * i;
            const isToday = iso(r.d) === iso(TODAY);

            return (
              <g key={iso(r.d)}>
                {showForecastBg && (
                  <>
                    <rect
                      x={fx}
                      y={pt - 10}
                      width={W - pr - fx}
                      height={H - pt - pb + 10}
                      fill="#F4F2FB"
                      rx="10"
                    />
                    <text x={fx + 8} y={pt + 2} style={{ fontSize: '11.5px', fill: '#64579F' }}>
                      Forecast
                    </text>
                  </>
                )}

                {r.future ? (
                  <path
                    d={topBar(cx - bw / 2, y(r.expected), bw, y(0) - y(r.expected), 5)}
                    fill="#C7BDEA"
                    stroke="#AEA1DD"
                    strokeWidth="1.2"
                    strokeDasharray="3 2"
                  />
                ) : (
                  <>
                    <path
                      d={topBar(cx - bw - 2, y(r.expected), bw, y(0) - y(r.expected), 5)}
                      fill="#C7BDEA"
                    />
                    <path
                      d={topBar(cx + 2, y(r.actual), bw, y(0) - y(r.actual), 5)}
                      fill="#B9DB90"
                    />
                  </>
                )}

                <text
                  x={cx}
                  y={H - pb + 18}
                  textAnchor="middle"
                  style={isToday ? { fontWeight: 700, fill: '#283024' } : undefined}
                >
                  {isToday ? 'Today' : fmtD(r.d, { weekday: 'short' })}
                </text>

                <text
                  x={cx}
                  y={H - pb + 33}
                  textAnchor="middle"
                  style={{ fontSize: '11px', fill: r.event ? '#AE4F2A' : '#848B7A' }}
                >
                  {r.event
                    ? r.event.name.replace('Weekend ', '').replace("New Year's Eve", 'NYE')
                    : r.d.getUTCDate()}
                </text>

                <rect
                  className="hit"
                  x={pl + gw * i}
                  y={pt}
                  width={gw}
                  height={H - pt - pb}
                  fill="transparent"
                  onMouseMove={(e) => handleHitMove(e, r)}
                />
              </g>
            );
          })}
        </svg>

        {tooltip && (
          <div className="tip" style={{ left: `${tooltip.left}px`, top: `${tooltip.top}px` }}>
            <b>
              {fmtD(tooltip.row.d)}
              {tooltip.row.event ? ' · ' + tooltip.row.event.name : ''}
            </b>
            {tooltip.row.actual != null && (
              <div>
                <span>Actual sales</span>
                <b>{n0(tooltip.row.actual)}</b>
              </div>
            )}
            <div>
              <span>Expected</span>
              <b>{n0(tooltip.row.expected)}</b>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
