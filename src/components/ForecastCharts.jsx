import React from 'react';
import { dateAt } from '../data/initialData';
import { eventOn } from '../engine/forecast';
import { fmtD, n0, nice, pct } from '../utils/format';

export function LineForecastChart({ product, events }) {
  const W = 720;
  const H = 290;
  const pl = 40;
  const pr = 10;
  const pt = 22;
  const pb = 40;
  const past = 28;
  const fut = 21;
  const n = past + fut;

  const act = product.sales.slice(-past);
  const fc = product.m.fc.slice(0, fut);
  const sd = product.m.sigma;

  const rawMax = Math.max(...act, ...fc.map((v) => v + 1.28 * sd), 1);
  const max = 4 * nice((rawMax * 1.05) / 4);
  const x = (i) => pl + ((W - pl - pr) * i) / (n - 1);
  const y = (v) => pt + (H - pt - pb) * (1 - Math.max(0, v) / max);

  const up = fc.map((v, i) => `${x(past + i)},${y(v + 1.28 * sd)}`);
  const lo = fc.map((v, i) => `${x(past + i)},${y(v - 1.28 * sd)}`).reverse();

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Line chart of the last 28 days of sales and the next 21 days of forecast for ${product.name}`}
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const v = (max * i) / 4;
        return (
          <g key={i}>
            <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke="#E3E8D7" />
            <text x={pl - 8} y={y(v) + 4} textAnchor="end">
              {n0(v)}
            </text>
          </g>
        );
      })}

      <rect
        x={x(past - 0.5)}
        y={pt - 12}
        width={W - pr - x(past - 0.5)}
        height={H - pt - pb + 12}
        fill="#F4F2FB"
        rx="10"
      />

      {Array.from({ length: n }, (_, i) => {
        const d = dateAt(i - past);
        const e = eventOn(d, events);
        const showLabel = d.getUTCDay() === 1 || i === past;
        return (
          <g key={i}>
            {e && (
              <rect
                x={x(i) - 5}
                y={pt}
                width="10"
                height={H - pt - pb}
                fill="#FBE6DA"
                opacity=".8"
                rx="4"
              >
                <title>
                  {e.name} · {fmtD(d)}
                </title>
              </rect>
            )}
            {showLabel && (
              <text
                x={x(i)}
                y={H - pb + 18}
                textAnchor="middle"
                style={i === past ? { fontWeight: 700, fill: '#283024' } : undefined}
              >
                {i === past ? 'Today' : fmtD(d, { day: 'numeric', month: 'short' })}
              </text>
            )}
          </g>
        );
      })}

      <polygon points={[...up, ...lo].join(' ')} fill="#DCD5F2" opacity=".75" />
      <polyline
        points={act.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
        fill="none"
        stroke="#7DB04C"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <polyline
        points={fc.map((v, i) => `${x(past + i)},${y(v)}`).join(' ')}
        fill="none"
        stroke="#64579F"
        strokeWidth="2.4"
        strokeDasharray="6 4"
        strokeLinejoin="round"
      />
      <text x={x(past) + 8} y={pt - 1} style={{ fontSize: '11.5px', fill: '#64579F' }}>
        Forecast with likely range
      </text>
    </svg>
  );
}

export function DowChart({ product }) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const order = [1, 2, 3, 4, 5, 6, 0];
  const d = product.m.model.dow;
  const max = Math.max(...d) * 1.1;

  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', height: '120px' }}>
      {order.map((k) => {
        const diff = Math.round((d[k] - 1) * 100);
        return (
          <div
            key={k}
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: '12px',
              color: 'var(--ink-2)',
            }}
          >
            <div
              style={{
                height: `${(85 * d[k]) / max}px`,
                background: d[k] > 1.1 ? 'var(--sage-300)' : 'var(--lav-200)',
                borderRadius: '8px 8px 3px 3px',
                marginBottom: '5px',
              }}
              title={`${names[k]}: ${pct(d[k])} of an average day`}
            />
            {names[k]}
            <br />
            <b style={{ color: 'var(--ink)' }}>
              {d[k] >= 1 ? '+' : '−'}
              {Math.abs(diff)}%
            </b>
          </div>
        );
      })}
    </div>
  );
}
