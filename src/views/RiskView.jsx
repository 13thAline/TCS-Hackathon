import React from 'react';
import { Icon } from '../components/Icon';
import { RunwayList } from '../components/RunwayList';

export function RiskView({ products, onPick }) {
  const list = [...products].sort((a, b) => a.r.cover - b.r.cover);
  const urgent = list.filter((p) => p.r.status === 'urgent');

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head">
          <h2>Run-out risk</h2>
          <span className="sub">
            Days until each shelf is empty, if sales follow the forecast. Orders already placed are
            counted when they arrive.
          </span>
        </div>

        {urgent.length > 0 && (
          <div className="bulk" style={{ background: 'var(--peach-50)' }}>
            <Icon name="alert" className="ic-alert" size={26} />
            <span className="grow">
              <b>{urgent.map((p) => p.name).join(', ')}</b> will run out before a delivery can
              arrive. Order today and consider a faster supplier.
            </span>
          </div>
        )}

        <RunwayList list={list} onPick={onPick} />
      </section>
    </div>
  );
}
