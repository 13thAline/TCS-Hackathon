import React, { useState } from 'react';
import { EVENT_TYPES, TODAY, dateAt, iso } from '../data/initialData';
import { fmtD } from '../utils/format';
import { MonthCalendar } from '../components/MonthCalendar';

export function CalendarView({ events, products, onAddEvent, onDeleteEvent }) {
  const [name, setName] = useState('');
  const [start, setStart] = useState(iso(dateAt(3)));
  const [end, setEnd] = useState(iso(dateAt(3)));
  const [type, setType] = useState('promo');

  const todayIso = iso(TODAY);
  const up = events
    .filter((e) => e.end >= todayIso)
    .sort((a, b) => a.start.localeCompare(b.start));
  const past = events
    .filter((e) => e.end < todayIso)
    .sort((a, b) => b.start.localeCompare(a.start));

  const effect = (e) =>
    products
      .map((p) => ({ p, u: p.m.model.uplift[e.type] || 1 }))
      .sort((a, b) => b.u - a.u)
      .slice(0, 3);

  const handleSubmit = (e) => {
    e.preventDefault();
    let s = start;
    let en = end;
    if (en < s) [s, en] = [en, s];
    onAddEvent({
      id: 'u' + Date.now(),
      name: name.trim() || 'Event',
      type,
      start: s,
      end: en,
    });
    setName('');
  };

  const renderRow = (e, isPast) => {
    const d = new Date(e.start + 'T00:00:00Z');
    return (
      <tr key={e.id} style={{ cursor: 'default' }}>
        <td>
          <b>{e.name}</b>
          <br />
          <span className="note">{EVENT_TYPES[e.type].label}</span>
        </td>
        <td>
          {fmtD(d)}
          {e.end !== e.start ? ' – ' + fmtD(new Date(e.end + 'T00:00:00Z')) : ''}
        </td>
        <td style={{ whiteSpace: 'normal' }}>
          {effect(e).map((x, idx) => (
            <React.Fragment key={x.p.id}>
              {idx > 0 && ' \u00A0 '}
              {x.p.emo} {x.u >= 1 ? '+' : '−'}
              {Math.abs(Math.round((x.u - 1) * 100))}%
            </React.Fragment>
          ))}
        </td>
        <td>
          {isPast ? (
            <span className="note">Learned from</span>
          ) : e.id.startsWith('u') ? (
            <button
              className="link"
              type="button"
              style={{ color: 'var(--peach-700)' }}
              onClick={() => onDeleteEvent(e.id)}
            >
              Remove
            </button>
          ) : (
            <span className="note">Planned</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="col">
      <MonthCalendar events={events} products={products} />

      <section className="panel">
        <div className="panel-head">
          <h2>Add an event</h2>
          <span className="sub">
            Promotions, festivals or local happenings. Forecasts update straight away using what
            similar events did before.
          </span>
        </div>

        <form className="form" id="evForm" onSubmit={handleSubmit}>
          <label>
            Name
            <input
              name="name"
              required
              placeholder="e.g. Street fair"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            From
            <input
              name="start"
              type="date"
              required
              min={todayIso}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            To
            <input
              name="end"
              type="date"
              required
              min={todayIso}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label>
            Type
            <select name="type" value={type} onChange={(e) => setType(e.target.value)}>
              {Object.entries(EVENT_TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <button className="btn btn-go" type="submit">
            Add event
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Upcoming</h2>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>When</th>
                <th>Expected lift (top products)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>{up.map((e) => renderRow(e, false))}</tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Past events</h2>
          <span className="sub">These taught the forecast how your customers react.</span>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>When</th>
                <th>Measured lift (top products)</th>
                <th></th>
              </tr>
            </thead>
            <tbody>{past.map((e) => renderRow(e, true))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
