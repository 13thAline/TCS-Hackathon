import React from 'react';
import { rup, sortByRisk, sum } from '../utils/format';
import { ActionTable } from '../components/ActionTable';
import { Icon } from '../components/Icon';

export function OrderView({
  products,
  pending,
  decisions,
  offers,
  settings,
  selectedId,
  checkedIds,
  onToggleCheck,
  onToggleCheckAll,
  onBulkApprove,
  onPick,
  onOpenOffer,
}) {
  const decidedIds = new Set(decisions.filter((d) => d.today).map((d) => d.id));
  const list = products
    .filter((p) => p.r.qty > 0 || decidedIds.has(p.id))
    .sort(sortByRisk);

  const selectedPending = pending.filter((p) => checkedIds.has(p.id));
  const done = decisions.filter((d) => d.today && d.final);
  const byId = (id) => products.find((p) => p.id === id);

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head">
          <h2>What to order</h2>
          <span className="sub">
            Each quantity covers sales until your next order in {settings.review} days, plus
            delivery time and a safety buffer.
          </span>
        </div>

        <div className="stat-line">
          <div>
            <b>{pending.length}</b>waiting for you
          </div>
          <div>
            <b>{rup(sum(pending.map((p) => p.r.cost)))}</b>suggested order value
          </div>
          <div>
            <b>{done.length}</b>approved today ·{' '}
            {rup(sum(done.map((d) => d.final * (byId(d.id)?.cost || 0))))}
          </div>
        </div>

        {pending.length > 0 && (
          <div className="bulk">
            <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                type="checkbox"
                id="checkAll"
                checked={selectedPending.length === pending.length}
                onChange={(e) => onToggleCheckAll(e.target.checked)}
              />{' '}
              Select all waiting
            </label>
            <span className="grow note">
              {selectedPending.length
                ? `${selectedPending.length} selected · ${rup(sum(selectedPending.map((p) => p.r.cost)))}`
                : 'Tick items to approve several at once.'}
            </span>
            <button
              className="btn btn-go btn-sm"
              type="button"
              disabled={!selectedPending.length}
              style={selectedPending.length ? undefined : { opacity: 0.5 }}
              onClick={onBulkApprove}
            >
              <Icon name="check" size={17} sw={2.4} />
              Approve selected
            </button>
          </div>
        )}

        <ActionTable
          list={list}
          selectedId={selectedId}
          decisions={decisions}
          offers={offers}
          onPick={onPick}
          onOpenOffer={onOpenOffer}
          check
          days={7}
          checkedIds={checkedIds}
          onToggleCheck={onToggleCheck}
        />
      </section>
    </div>
  );
}
