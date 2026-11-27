import React, { useEffect, useState } from 'react';
import { HIST_DAYS } from '../data/initialData';
import { buildReasons } from '../engine/forecast';
import { askShelfBuddy } from '../services/shelfBuddy';
import { n0, pct, rup } from '../utils/format';
import { Icon } from './Icon';
import { RichText } from './RichText';

const REJECT_REASONS = [
  'Supplier can’t deliver',
  'Have stock elsewhere',
  'Price is too high',
  'Expecting lower demand',
];

export function DecisionCentre({
  product,
  pending,
  decisions,
  events,
  offers = {},
  animKey,
  isExpanded = false,
  onToggleExpand,
  onSelect,
  onDecide,
  onUndo,
  onOpenOffer,
  onToast,
}) {
  const [mode, setMode] = useState(null); // null | 'modify' | 'reject'
  const [modQty, setModQty] = useState(0);
  const [rejectReason, setRejectReason] = useState(null);

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReply, setAiReply] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setMode(null);
    setRejectReason(null);
    setAiReply('');
    setAiError('');
  }, [product?.id]);

  if (!product) return null;

  const p = product;
  const r = p.r;
  const idx = pending.findIndex((x) => x.id === p.id);
  const decided = decisions.find((d) => d.id === p.id && d.today);
  const activeOffer = offers[p.id];

  const rel = p.m.reliability;
  const relLbl = rel >= 80 ? 'High' : rel >= 65 ? 'Medium' : 'Low';
  const relCls = rel >= 80 ? 's-healthy' : rel >= 65 ? 's-order' : 's-urgent';
  const recCls = r.qty === 0 ? 'is-none' : r.status === 'urgent' ? 'is-urgent' : '';
  const kicker =
    r.qty === 0 ? 'No order needed' : r.status === 'urgent' ? 'Order today' : 'Recommended order';

  const reasons = buildReasons(p, events);

  // Order maths bars
  const need = r.demand + r.buffer;
  const have = p.stock + p.onOrder;
  const scale = Math.max(need, have, r.qty + have, 1);
  const w = (v) => ((100 * v) / scale).toFixed(2) + '%';
  const gap = Math.max(0, r.qty);
  const over = Math.max(0, have - need);
  const lbl = (v, text) => (v / scale > 0.14 ? text : '');

  const askBuddy = async (question) => {
    setAiError('');
    setAiLoading(true);
    try {
      setAiReply(await askShelfBuddy({ product: p, reasons, activeOffer, question }));
    } catch (err) {
      setAiError(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const stepQueue = (delta) => {
    const nextIdx = idx < 0 ? 0 : idx + delta;
    if (pending[nextIdx]) onSelect(pending[nextIdx].id);
  };

  const openModify = () => {
    setModQty(r.qty || p.pack);
    setMode('modify');
  };

  const confirmModify = () => {
    const v = Math.max(0, Math.round(Number(modQty) || 0));
    if (!v) {
      onToast('Enter a quantity above zero, or reject the order.');
      return;
    }
    onDecide(p, v === r.qty ? 'Approved' : 'Changed', v, v !== r.qty ? `Suggested ${r.qty}` : '');
    setMode(null);
  };

  const renderModifyBox = () => (
    <div style={{ marginTop: '10px' }}>
      <p className="note" style={{ marginBottom: '8px' }}>
        Set your own quantity (suggested: {r.qty}, packs of {p.pack}).
      </p>
      <div className="stepper">
        <button
          type="button"
          aria-label="One pack less"
          onClick={() => setModQty((q) => Math.max(0, q - p.pack))}
        >
          −
        </button>
        <input
          id="modQty"
          type="number"
          min="0"
          step={p.pack}
          value={modQty}
          aria-label="Order quantity"
          onChange={(e) => setModQty(Math.max(0, Math.round(Number(e.target.value) || 0)))}
        />
        <button
          type="button"
          aria-label="One pack more"
          onClick={() => setModQty((q) => Math.max(0, q + p.pack))}
        >
          +
        </button>
        <span className="note">{p.unit}</span>
      </div>
      <div className="actions" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
        <button className="btn btn-go" type="button" onClick={confirmModify}>
          <Icon name="check" size={19} sw={2.4} />
          Approve {modQty} {p.unit}
        </button>
        <button className="btn" type="button" onClick={() => setMode(null)}>
          Cancel
        </button>
      </div>
    </div>
  );

  return (
    <aside className={`dc${isExpanded ? ' is-expanded' : ''}`}>
      <section className="panel" aria-labelledby="dcTitle">
        <div className="dc-head">
          <h2 id="dcTitle">Decision centre</h2>
          {onToggleExpand && (
            <button
              type="button"
              className="dc-expand-btn"
              aria-expanded={isExpanded}
              title={isExpanded ? 'Collapse decision centre' : 'Expand decision centre'}
              onClick={onToggleExpand}
            >
              <Icon name={isExpanded ? 'collapse' : 'expand'} size={15} sw={2.1} />
              {isExpanded ? 'Collapse' : 'Expand'}
            </button>
          )}
        </div>

        <div className="queue">
          {pending.length ? (
            <>
              <button
                type="button"
                aria-label="Previous recommendation"
                disabled={idx <= 0}
                onClick={() => stepQueue(-1)}
              >
                <Icon name="left" size={16} sw={2.2} />
              </button>
              <span>
                {idx >= 0
                  ? `${idx + 1} of ${pending.length} to review`
                  : `${pending.length} other order${pending.length > 1 ? 's' : ''} to review`}
              </span>
              <button
                type="button"
                aria-label="Next recommendation"
                disabled={idx >= pending.length - 1 && idx >= 0}
                onClick={() => stepQueue(1)}
              >
                <Icon name="right" size={16} sw={2.2} />
              </button>
            </>
          ) : (
            <span>All recommendations reviewed for today.</span>
          )}
        </div>

        <div style={{ height: '14px' }} />

        <div className={`rec ${recCls}`}>
          <div className="kicker">
            <Icon name="spark" size={18} sw={2} />
            {kicker}
            {activeOffer && (
              <span className="offer-pill" style={{ marginLeft: 'auto' }}>
                {activeOffer.discountPct}% offer active
              </span>
            )}
          </div>
          <h3>{p.name}</h3>
          <div className="big-emo" aria-hidden="true">
            {p.emo}
          </div>
          <div className="qty">{r.qty ? `${r.qty} ${p.unit}` : 'Hold'}</div>
          <p>
            {r.qty
              ? `${r.qty / p.pack} supplier pack${r.qty / p.pack > 1 ? 's' : ''} of ${p.pack} · about ${rup(r.cost)}`
              : r.status === 'excess'
                ? 'You have more than enough on the shelf.'
                : 'Stock is enough for now.'}
          </p>
        </div>

        <div style={{ height: '18px' }} />

        <div className="dc-expand-grid">
          <div className="dc-expand-col">
            <h4>Why this recommendation?</h4>
            <ul className="why">
              {reasons.map((item, i) => (
                <li key={i}>
                  <Icon name={item.ic} className={item.cls} size={26} sw={1.8} />
                  <span>{item.t}</span>
                </li>
              ))}
            </ul>

            <div style={{ height: '16px' }} />

            <div
              key={`${p.id}-${animKey}`}
              className="maths animate"
              aria-label="How the order quantity is worked out"
            >
              <h4 style={{ marginBottom: '4px' }}>How the number is worked out</h4>
              <div className="mrow-label">
                <span>Needed for the next {r.H} days</span>
                <span>{n0(need)}</span>
              </div>
              <div className="mbar">
                <span className="m-dem" style={{ width: w(r.demand) }}>
                  {lbl(r.demand, n0(r.demand) + ' expected')}
                </span>
                <span className="m-buf" style={{ width: w(r.buffer) }}>
                  {lbl(r.buffer, '+' + r.buffer)}
                </span>
              </div>

              <div className="mrow-label">
                <span>What you&apos;ll have</span>
                <span>{n0(have + gap)}</span>
              </div>
              <div className="mbar">
                <span className="m-stock" style={{ width: w(p.stock) }}>
                  {lbl(p.stock, p.stock + ' in stock')}
                </span>
                {p.onOrder > 0 && (
                  <span className="m-onord" style={{ width: w(p.onOrder) }}>
                    {lbl(p.onOrder, p.onOrder + ' coming')}
                  </span>
                )}
                {gap > 0 && (
                  <span className="m-gap" style={{ width: w(gap) }}>
                    {lbl(gap, '+' + gap + ' order')}
                  </span>
                )}
              </div>

              <div className="eq">
                <b>{n0(r.demand)}</b> expected sales <span>+</span> <b>{r.buffer}</b> safety buffer{' '}
                <span>−</span> <b>{p.stock}</b> in stock
                {p.onOrder > 0 && (
                  <>
                    {' '}
                    <span>−</span> <b>{p.onOrder}</b> on order
                  </>
                )}{' '}
                <span>=</span> <b>{r.need > 0 ? n0(r.need) : 0}</b> short
                {r.qty ? (
                  <>
                    , rounded up to full packs of {p.pack}: <b className="res">{r.qty}</b>
                  </>
                ) : over > 0 ? (
                  `. You're covered with ${n0(over)} spare.`
                ) : (
                  '.'
                )}
              </div>
            </div>

            <div style={{ height: '18px' }} />

            <div className="rel-head">
              <h4 style={{ margin: 0 }}>Forecast reliability</h4>
              <span className={`rel-pill ${relCls}`}>{relLbl}</span>
            </div>
            <div className="meter-row">
              <div
                className="meter"
                role="meter"
                aria-valuenow={rel}
                aria-valuemin="0"
                aria-valuemax="100"
                aria-label="Forecast reliability"
              >
                <span
                  style={{
                    width: `${rel}%`,
                    background:
                      rel < 65 ? 'var(--peach-300)' : rel < 80 ? 'var(--butter-300)' : undefined,
                  }}
                />
              </div>
              <b>{rel}%</b>
            </div>
            <p className="note">
              Tested on the last 14 days: forecasts were off by about {pct(p.m.wape)} on average. Based
              on {HIST_DAYS} days of sales. Supplier delivery time: {p.lead} day
              {p.lead > 1 ? 's' : ''}.
            </p>
          </div>

          <div className="dc-expand-col">
            <hr className="dc-sep" />

            <h4>Your decision</h4>
            {decided ? (
              <div className="done">
                <Icon name={decided.action === 'Rejected' ? 'x' : 'check'} size={20} sw={2.2} />
                <span>
                  <b>{decided.action}</b>
                  {decided.final ? ` · ${decided.final} ${p.unit} ordered` : ''}
                  {decided.reason ? ` · ${decided.reason}` : ''}.{' '}
                  <button className="link" type="button" onClick={() => onUndo(p.id)}>
                    Undo
                  </button>
                </span>
              </div>
            ) : !r.qty ? (
              <>
                <p className="note" style={{ marginBottom: '10px' }}>
                  Nothing to approve for this product today.
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button className="btn btn-sm" type="button" onClick={openModify}>
                    <Icon name="pencil" />
                    Order anyway
                  </button>
                  {onOpenOffer && r.status === 'excess' && (
                    <button
                      className="btn btn-go btn-sm"
                      type="button"
                      onClick={() => onOpenOffer(p.id)}
                    >
                      <Icon name="tag" size={16} />
                      Put on offer
                    </button>
                  )}
                </div>
                {mode === 'modify' && renderModifyBox()}
              </>
            ) : mode === 'modify' ? (
              renderModifyBox()
            ) : mode === 'reject' ? (
              <>
                <p className="note" style={{ marginBottom: '8px' }}>
                  What&apos;s the reason? It helps you review decisions later.
                </p>
                <div className="chips">
                  {REJECT_REASONS.map((reasonText) => (
                    <button
                      key={reasonText}
                      className="chip"
                      type="button"
                      aria-pressed={rejectReason === reasonText}
                      onClick={() => setRejectReason(reasonText)}
                    >
                      {reasonText}
                    </button>
                  ))}
                </div>
                <div className="actions" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <button
                    className="btn btn-no"
                    type="button"
                    onClick={() => {
                      onDecide(p, 'Rejected', 0, rejectReason || '');
                      setMode(null);
                      setRejectReason(null);
                    }}
                  >
                    <Icon name="x" />
                    Reject order
                  </button>
                  <button className="btn" type="button" onClick={() => setMode(null)}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div className="actions">
                <button
                  className="btn btn-go"
                  type="button"
                  onClick={() => onDecide(p, 'Approved', r.qty, '')}
                >
                  <Icon name="check" size={19} sw={2.4} />
                  Approve
                </button>
                <button className="btn" type="button" onClick={openModify}>
                  <Icon name="pencil" />
                  Change
                </button>
                <button className="btn btn-no" type="button" onClick={() => setMode('reject')}>
                  <Icon name="x" size={19} sw={2.2} />
                  Reject
                </button>
              </div>
            )}

            <div style={{ height: '16px' }} />

            <div className="ai-box" aria-label="Shelf Buddy assistant">
              <div className="ai-head">
                <Icon name="spark" size={17} sw={2} />
                <h4>Shelf Buddy</h4>
              </div>

              <div className="chips" style={{ marginBottom: '6px' }}>
                {[
                  'Should I approve this order?',
                  'Any shelf-life or promo risk?',
                  'How can I improve profit here?',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="chip"
                    style={{ fontSize: '12.5px', padding: '4px 10px' }}
                    disabled={aiLoading}
                    onClick={() => {
                      setAiQuestion(preset);
                      askBuddy(preset);
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form
                className="ai-ask"
                onSubmit={(e) => {
                  e.preventDefault();
                  askBuddy(aiQuestion);
                }}
              >
                <label className="sr" htmlFor="aiQuestion">
                  Ask Shelf Buddy about {p.name}
                </label>
                <input
                  id="aiQuestion"
                  type="text"
                  placeholder={`Ask Shelf Buddy about ${p.name}…`}
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                />
                <button className="btn btn-sm" type="submit" disabled={aiLoading}>
                  {aiLoading ? 'Thinking…' : 'Ask'}
                </button>
              </form>

              {aiError && <div className="ai-err">{aiError}</div>}
              {aiReply && <RichText className="ai-reply" text={aiReply} />}
            </div>

            <div style={{ height: '12px' }} />
            <div className="final">
              <Icon name="info" size={18} sw={1.8} />
              You always make the final decision.
            </div>
          </div>
        </div>
      </section>
    </aside>
  );
}
