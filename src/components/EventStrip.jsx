import React from 'react';
import { DAY, TODAY, iso } from '../data/initialData';
import { fmtD, pct } from '../utils/format';

export function EventStrip({ events, products }) {
  const up = events
    .filter((e) => e.end >= iso(TODAY))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 5);

  return (
    <div className="events">
      {up.map((e) => {
        const d = new Date(e.start + 'T00:00:00Z');
        const days = Math.round((d - TODAY) / DAY);
        const top = products
          .map((p) => ({ p, u: p.m.model.uplift[e.type] || 1 }))
          .sort((a, b) => b.u - a.u)
          .slice(0, 2)
          .filter((x) => x.u > 1.1);

        return (
          <div key={e.id} className={`ev t-${e.type}`}>
            <b>{e.name}</b>
            <span>
              {fmtD(d)}
              {e.end !== e.start
                ? '–' + fmtD(new Date(e.end + 'T00:00:00Z'), { day: 'numeric' })
                : ''}{' '}
              · {days <= 0 ? 'now' : days === 1 ? 'tomorrow' : 'in ' + days + ' days'}
            </span>
            <div className="impact">
              {top.length
                ? 'Biggest lift: ' + top.map((x) => `${x.p.emo} +${pct(x.u - 1)}`).join(', ')
                : 'No clear effect yet'}
            </div>
          </div>
        );
      })}
    </div>
  );
}
