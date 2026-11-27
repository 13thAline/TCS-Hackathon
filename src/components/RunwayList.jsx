import React from 'react';
import { fmtCover, fmtD } from '../utils/format';

export function RunwayList({ list, onPick }) {
  const MAX = 21;

  return (
    <>
      <div className="runway">
        {list.map((p) => {
          const r = p.r;
          const w = (Math.min(r.cover, MAX) / MAX) * 100;
          const lp = (p.lead / MAX) * 100;

          return (
            <button key={p.id} className="rw" type="button" onClick={() => onPick(p.id)}>
              <div className="prod">
                <span className="emo" aria-hidden="true">
                  {p.emo}
                </span>
                <span
                  style={{
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {p.name}
                </span>
              </div>

              <div
                className="track"
                title={`Lasts ${fmtCover(r.cover)}; delivery takes ${p.lead} days`}
              >
                <div className={`fill s-${r.status}`} style={{ width: `${Math.max(w, 2)}%` }} />
                <div className="lead" style={{ left: `${lp}%` }} />
              </div>

              <div className="rw-label">
                <b>{fmtCover(r.cover)}</b>
                <br />
                {r.runout ? 'empty by ' + fmtD(r.runout) : 'well stocked'}
              </div>
            </button>
          );
        })}
      </div>

      <div className="axis" aria-hidden="true">
        <span />
        <div>
          <span>Today</span>
          <span>1 week</span>
          <span>2 weeks</span>
          <span>3 weeks+</span>
        </div>
        <span />
      </div>

      <p className="note" style={{ marginTop: '12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
        <span
          style={{
            display: 'inline-block',
            width: 0,
            height: '16px',
            borderLeft: '2px dashed var(--ink-3)',
          }}
        />
        Dashed line: supplier delivery time. A bar that ends before its line means the shelf will be
        empty before a new order can arrive.
      </p>
    </>
  );
}
