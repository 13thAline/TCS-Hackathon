import React from 'react';
import { fmtCover, n0, sum } from '../utils/format';
import { ProductCell, StatusBadge } from './Badges';

export function ActionTable({
  list,
  selectedId,
  decisions,
  offers = {},
  onPick,
  onOpenOffer,
  check = false,
  days = 7,
  checkedIds,
  onToggleCheck,
}) {
  if (!list.length) {
    return (
      <div className="empty-state">
        <b>Nothing here right now</b>
        Every product matching this view is in good shape.
      </div>
    );
  }

  return (
    <div className="tbl-wrap">
      <table>
        <thead>
          <tr>
            {check && (
              <th style={{ width: '30px' }}>
                <span className="sr">Select</span>
              </th>
            )}
            <th>Product</th>
            <th>In stock</th>
            <th>Next {days} days</th>
            <th>Lasts</th>
            <th>Order</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {list.map((p) => {
            const r = p.r;
            const ex = sum(p.m.fc.slice(0, days));
            const d = decisions.find((x) => x.id === p.id && x.today);
            const activeOffer = offers[p.id];
            const isExcess = r.status === 'excess';

            return (
              <tr
                key={p.id}
                className={selectedId === p.id ? 'is-sel' : undefined}
                title={isExcess && onOpenOffer ? 'Click to put on offer & view margin analysis' : undefined}
                onClick={() => {
                  if (isExcess && onOpenOffer) {
                    onOpenOffer(p.id);
                  } else {
                    onPick(p.id);
                  }
                }}
              >
                {check && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checkedIds.has(p.id)}
                      disabled={Boolean(d)}
                      aria-label={`Select ${p.name}`}
                      onChange={(e) => onToggleCheck(p.id, e.target.checked)}
                    />
                  </td>
                )}
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ProductCell product={p} />
                    {activeOffer && (
                      <span className="offer-pill">{activeOffer.discountPct}% off</span>
                    )}
                  </div>
                </td>
                <td>
                  {p.stock}
                  {p.onOrder > 0 && (
                    <>
                      <br />
                      <span className="ordered">+{p.onOrder} on order</span>
                    </>
                  )}
                </td>
                <td>{n0(ex)}</td>
                <td>{fmtCover(r.cover)}</td>
                <td>
                  {d ? (
                    <span className="ordered">
                      {d.action}
                      {d.final ? ' · ' + d.final : ''}
                    </span>
                  ) : (
                    <span className={`num-pill ${r.qty ? '' : 'zero'}`}>{r.qty || '–'}</span>
                  )}
                </td>
                <td>
                  {isExcess && onOpenOffer ? (
                    <button
                      type="button"
                      className="badge s-excess badge-btn"
                      title="Open offer & profit margin analysis"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenOffer(p.id);
                      }}
                    >
                      Too much stock → Offer
                    </button>
                  ) : (
                    <StatusBadge status={r.status} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
