import React, { useMemo, useState } from 'react';
import { DAY, EVENT_TYPES, TODAY, iso } from '../data/initialData';
import { fmtD } from '../utils/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const KINDS = {
  refill: { label: 'Refill / order by', cls: 'k-refill' },
  festival: { label: 'Festival or holiday', cls: 'k-festival' },
  promo: { label: 'Promotion', cls: 'k-promo' },
  payday: { label: 'Payday', cls: 'k-payday' },
  other: { label: 'Local event', cls: 'k-other' },
};

const parse = (s) => new Date(s + 'T00:00:00Z');

// The last day to place an order so it lands before the product runs out.
export function refillDates(products) {
  const todayIso = iso(TODAY);
  return products
    .map((p) => {
      let date = null;
      if (p.r.runout) {
        const orderBy = new Date(p.r.runout.getTime() - p.lead * DAY);
        date = iso(orderBy) < todayIso ? todayIso : iso(orderBy);
      } else if (p.r.qty > 0) {
        date = todayIso;
      }
      return date ? { date, p } : null;
    })
    .filter(Boolean);
}

// Map of 'YYYY-MM-DD' → [{ kind, text }] for every marked day.
function buildMarks(events, products) {
  const marks = new Map();
  const add = (date, item) => {
    if (!marks.has(date)) marks.set(date, []);
    marks.get(date).push(item);
  };

  for (const e of events) {
    for (let t = parse(e.start).getTime(); t <= parse(e.end).getTime(); t += DAY) {
      add(iso(new Date(t)), { kind: e.type in KINDS ? e.type : 'other', text: e.name });
    }
  }
  for (const { date, p } of refillDates(products)) {
    const runout = p.r.runout ? `runs out ${fmtD(p.r.runout)}` : 'order recommended';
    add(date, {
      kind: 'refill',
      text: `${p.emo} ${p.name}`,
      detail: `${runout} · ${p.lead}-day delivery${p.r.qty ? ` · suggested ${p.r.qty} ${p.unit}` : ''}`,
      name: `${p.emo} ${p.name}`,
    });
  }
  return marks;
}

function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first
  const start = first.getTime() - lead * DAY;
  return Array.from({ length: 42 }, (_, i) => new Date(start + i * DAY));
}

export function MonthCalendar({ events, products, compact = false, onOpen }) {
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(iso(TODAY));

  const marks = useMemo(() => buildMarks(events, products), [events, products]);
  const year = TODAY.getUTCFullYear();
  const monthDate = new Date(Date.UTC(year, TODAY.getUTCMonth() + offset, 1));
  const month = monthDate.getUTCMonth();
  const days = monthGrid(monthDate.getUTCFullYear(), month);
  const title = monthDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const todayIso = iso(TODAY);

  const kindsOn = (key) => [...new Set((marks.get(key) || []).map((m) => m.kind))];

  const upcoming = [...marks.entries()]
    .filter(([key]) => key >= todayIso)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, 4);

  const cell = (d) => {
    const key = iso(d);
    const kinds = kindsOn(key);
    const cls = [
      'mc-day',
      d.getUTCMonth() !== month && 'is-out',
      key === todayIso && 'is-today',
      key < todayIso && 'is-past',
      !compact && key === picked && 'is-picked',
      kinds.includes('refill') && 'has-refill',
      kinds.includes('festival') && 'has-festival',
    ].filter(Boolean).join(' ');
    const dots = kinds.map((k) => <i key={k} className={`mc-dot ${KINDS[k].cls}`} />);
    const label = `${fmtD(d, { weekday: 'long', day: 'numeric', month: 'long' })}${
      kinds.length ? ': ' + kinds.map((k) => KINDS[k].label).join(', ') : ''}`;

    if (compact) {
      return (
        <div key={key} className={cls}>
          <span className="mc-num">{d.getUTCDate()}</span>
          <span className="mc-dots">{dots}</span>
        </div>
      );
    }
    return (
      <button
        key={key}
        type="button"
        className={cls}
        aria-label={label}
        aria-pressed={key === picked}
        onClick={() => setPicked(key)}
      >
        <span className="mc-num">{d.getUTCDate()}</span>
        <span className="mc-dots">{dots}</span>
      </button>
    );
  };

  const legend = (
    <div className="mc-legend">
      {Object.entries(KINDS).map(([k, v]) => (
        <span key={k}>
          <i className={`mc-dot ${v.cls}`} />
          {v.label}
        </span>
      ))}
    </div>
  );

  const grid = (
    <div className="mc-grid" aria-hidden={compact || undefined}>
      {WEEKDAYS.map((w) => (
        <span key={w} className="mc-wd">{compact ? w[0] : w}</span>
      ))}
      {days.map(cell)}
    </div>
  );

  if (compact) {
    const open = () => onOpen?.();
    return (
      <section
        className="panel mc-card"
        role="link"
        tabIndex={0}
        aria-label="Open the calendar: refill dates and holidays"
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        }}
      >
        <div className="panel-head">
          <h2>Calendar</h2>
          <span className="sub">Refill dates and holidays for {title}.</span>
          <div className="end">
            <span className="link">Open calendar →</span>
          </div>
        </div>
        <div className="mc-compact">
          {grid}
          <ul className="mc-next">
            {upcoming.length ? upcoming.map(([key, items]) => (
              <li key={key}>
                <b>{key === todayIso ? 'Today' : fmtD(parse(key))}</b>
                {items.slice(0, 2).map((m, i) => (
                  <span key={i}>
                    <i className={`mc-dot ${KINDS[m.kind].cls}`} />
                    {m.kind === 'refill' ? `Order ${m.name}` : m.text}
                  </span>
                ))}
                {items.length > 2 && <span className="note">+{items.length - 2} more</span>}
              </li>
            )) : <li className="note">Nothing coming up.</li>}
          </ul>
        </div>
        {legend}
      </section>
    );
  }

  const pickedItems = marks.get(picked) || [];
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="sub">
          Refill dates are the last day to order so stock arrives before it runs out.
        </span>
        <div className="end">
          <button className="btn btn-sm" type="button" aria-label="Previous month" onClick={() => setOffset((o) => o - 1)}>‹</button>
          <button className="btn btn-sm" type="button" disabled={offset === 0} onClick={() => { setOffset(0); setPicked(todayIso); }}>Today</button>
          <button className="btn btn-sm" type="button" aria-label="Next month" onClick={() => setOffset((o) => o + 1)}>›</button>
        </div>
      </div>
      <div className="mc-full">
        <div>
          {grid}
          {legend}
        </div>
      <div className="mc-detail" aria-live="polite">
        <h3>{picked === todayIso ? 'Today' : fmtD(parse(picked), { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {pickedItems.length ? (
          <ul>
            {pickedItems.map((m, i) => (
              <li key={i}>
                <i className={`mc-dot ${KINDS[m.kind].cls}`} />
                <span>
                  <b>{m.kind === 'refill' ? `Order ${m.name}` : m.text}</b>
                  <span className="note">
                    {m.kind === 'refill' ? m.detail : EVENT_TYPES[m.kind]?.label || KINDS[m.kind].label}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="note">No refills or events on this day.</p>
        )}
      </div>
      </div>
    </section>
  );
}
