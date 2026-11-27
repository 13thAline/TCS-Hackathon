import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultPolicy, total } from '../engine/advisor';
import { CyclonePanel } from './CyclonePanel';
import './advisor.css';

const auditKey = 'stocksense-advisor-audit-v1';
const percent = (value) => value == null ? '—' : `${Math.round(value * 100)}%`;
const units = (value) => Number.isFinite(value) ? Math.round(value).toLocaleString() : '—';

function readAudit() {
  try {
    return JSON.parse(localStorage.getItem(auditKey) || '[]');
  } catch {
    return [];
  }
}

function downloadAudit(audit) {
  const headers = [...new Set(audit.flatMap(Object.keys))];
  const cell = (value) => {
    const plain = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(plain) ? "'" + plain : plain;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [headers.map(cell), ...audit.map((row) => headers.map((key) => cell(row[key])))]
    .map((row) => row.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'restockly-audit.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const policyFields = [
  ['lead', 'Lead days', 0, 7, 1], ['review', 'Review days', 1, 7, 1],
  ['promo', 'Assumed promo uplift (%)', 0, 100, 1], ['shelf', 'Shelf life (0 = unset)', 0, 7, 1],
  ['pack', 'Units per pack', 1, 1000, 1], ['max', 'Maximum units', 0, 10000, 1],
  ['inbound', 'Confirmed inbound units', 0, 10000, 1], ['arrival', 'Inbound arrival day (0 = today)', 0, 7, 1],
  ['service', 'Service target', 0.5, 0.99, 0.01],
];

const PriorityQueue = React.memo(function PriorityQueue({ products, active, select }) {
  return <div className="tbl-wrap">
    <table>
      <thead><tr><th className="l">Series</th><th>Stock</th><th>Before delivery</th><th>Order</th><th className="l">Alert</th></tr></thead>
      <tbody>{products.map((item) => <tr key={item.id} aria-selected={item.id === active}>
        <td className="l"><button className="advisor-link" type="button" onClick={() => select(item.id)}>
          {item.label}<small>{item.region} · {item.channel}</small>
        </button></td>
        <td>{units(item.stock)}</td><td>{percent(item.risk.before)}</td><td>{units(item.risk.quantity)}</td>
        <td className="l">{item.age ? 'Confirm stock' : item.risk.before >= 0.5
          ? item.risk.shortageDay == null ? 'Urgent' : `Urgent · day ${item.risk.shortageDay + 1}`
          : item.risk.reason || '—'}</td>
      </tr>)}</tbody>
    </table>
  </div>;
});

function Replay({ bundle, request, product }) {
  const [weeks, setWeeks] = useState(8);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [replay, setReplay] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cost, setCost] = useState(0);
  const [margin, setMargin] = useState(0);
  async function run() {
    setBusy(true);
    setReplay(null);
    setError('');
    try {
      setReplay(await request('replay', { weeks, product: selectedOnly ? product.id : null }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  const savings = replay && (replay.actualReceipts - replay.ordered) * cost
    - (replay.advisor.missing - replay.historical.missing) * margin;
  return <section className="panel advisor-panel">
    <h2>Historical policy replay</h2>
    <p>Each complete week starts at its recorded stock. Both policies face recorded sales. Historical receipts are replayed on their recorded dates.</p>
    <div className="advisor-controls">
      <label>Test weeks<input type="number" min="1" max={bundle.weeks.length} value={weeks}
        onChange={(event) => setWeeks(Math.max(1, Math.min(bundle.weeks.length, +event.target.value)))} /></label>
      <label><input type="checkbox" checked={selectedOnly} onChange={(event) => setSelectedOnly(event.target.checked)} /> Selected series only</label>
      <button className="btn btn-go" type="button" onClick={run} disabled={busy}>{busy ? 'Replaying…' : 'Run replay'}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {replay && <div aria-live="polite">
      <p>{replay.windows} scored windows · {replay.candidates - replay.windows} additionally excluded by policy coverage · {replay.actualZero} reported zero-stock days in those windows.</p>
      <div className="tbl-wrap"><table>
        <thead><tr><th className="l">Simulated outcome</th><th>Historical receipts</th><th>Advisor</th></tr></thead>
        <tbody>
          <tr><td className="l">Shortage days</td><td>{units(replay.historical.shortageDays)}</td><td>{units(replay.advisor.shortageDays)}</td></tr>
          <tr><td className="l">Unfilled units</td><td>{units(replay.historical.missing)}</td><td>{units(replay.advisor.missing)}</td></tr>
          <tr><td className="l">Ending stock units</td><td>{units(replay.historical.remaining)}</td><td>{units(replay.advisor.remaining)}</td></tr>
          <tr><td className="l">Replenishment units</td><td>{units(replay.actualReceipts)}</td><td>{units(replay.ordered)}</td></tr>
        </tbody>
      </table></div>
      <div className="advisor-controls">
        <label>Assumed unit cost<input type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(Math.max(0, +event.target.value))} /></label>
        <label>Assumed lost margin per unit<input type="number" min="0" step="0.01" value={margin} onChange={(event) => setMargin(Math.max(0, +event.target.value))} /></label>
      </div>
      {!!(cost || margin) && <p>Estimated change in procurement cost and lost margin (savings if positive) <strong>{savings.toFixed(2)}</strong>.</p>}
      <small>Each advisor window uses one order at the forecast origin. Ending stock is an excess proxy. Expiry, disposal and actual financial losses are unavailable.</small>
    </div>}
  </section>;
}

export function AdvisorView({ showDisaster, onOpenDisaster }) {
  const [bundle, setBundle] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [search, setSearch] = useState('');
  const [cyclone, setCyclone] = useState(null);
  const [stormProducts, setStormProducts] = useState(null);
  const [stormBusy, setStormBusy] = useState(false);
  const [stormError, setStormError] = useState('');
  const [policy, setPolicy] = useState(defaultPolicy);
  const [calendarImpact, setCalendarImpact] = useState(null);
  const [scenario, setScenario] = useState(null);
  const [audit, setAudit] = useState(readAudit);
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState('');
  const [message, setMessage] = useState('');
  const worker = useRef(null);
  const pending = useRef(new Map());
  const sequence = useRef(0);

  const request = useMemo(() => (action, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence.current;
    pending.current.set(id, { resolve, reject });
    worker.current.postMessage({ id, action, ...params });
  }), []);

  useEffect(() => {
    const instance = new Worker(new URL('../engine/advisorWorker.js', import.meta.url), { type: 'module' });
    const requests = pending.current;
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      const callback = requests.get(data.id);
      requests.delete(data.id);
      if (data.error) callback?.reject(new Error(data.error));
      else callback?.resolve(data.result);
    };
    instance.onerror = () => setError('The forecast worker could not start.');
    const url = new URL(`${import.meta.env.BASE_URL}data/`, document.baseURI).href;
    let live = true;
    request('load', { url }).then((data) => {
      if (live) setBundle(data);
    }).catch((failure) => { if (live) setError(failure.message); });
    return () => { live = false; instance.terminate(); requests.clear(); };
  }, [request]);

  const ranked = useMemo(() => [...(stormProducts || bundle?.products || [])].sort((a, b) =>
    (b.risk.before ?? -1) - (a.risk.before ?? -1) || (b.risk.without ?? -1) - (a.risk.without ?? -1)), [bundle, stormProducts]);
  const product = ranked.find((item) => item.id === selected) || ranked[0];
  const currentPolicy = useMemo(() => ({ ...policy, lead: policy.lead ?? product?.lead }), [policy, product]);

  useEffect(() => {
    if (!product) return;
    let live = true;
    const timer = setTimeout(() => {
      request('scenario', { product: product.id, policy: currentPolicy, event: cyclone }).then((result) => {
        if (live) setScenario({ id: product.id, policy: currentPolicy, event: cyclone, result });
      }).catch((failure) => { if (live) setError(failure.message); });
    }, 20);
    return () => { live = false; clearTimeout(timer); };
  }, [product, currentPolicy, cyclone, request]);

  const visible = useMemo(() => ranked.filter((item) =>
    `${item.label} ${item.region} ${item.channel}`.toLowerCase().includes(search.toLowerCase())), [ranked, search]);
  const pick = useCallback((id) => {
    setSelected(id);
    setPolicy(defaultPolicy);
    setMessage('');
    setNote('');
    setEdit('');
  }, []);

  useEffect(() => {
    if (bundle && showDisaster) {
      const section = document.getElementById('disaster-preparedness');
      section?.focus({ preventScroll: true });
      section?.scrollIntoView();
    }
  }, [bundle, showDisaster]);

  if (error) return <p role="alert">{error}</p>;
  if (!bundle) return <p role="status">Loading trained forecasts…</p>;

  const risk = scenario?.id === product.id && scenario.policy === currentPolicy && scenario.event === cyclone ? scenario.result : null;
  const urgentCount = ranked.filter((item) => item.age === 0 && item.risk.before >= 0.5).length;
  async function changeCyclone(event) {
    setStormBusy(true);
    setStormError('');
    setMessage('');
    try {
      const adjusted = event ? await request('cyclone', { event }) : null;
      setStormProducts(adjusted);
      setCyclone(event);
    } catch (failure) {
      setStormError(failure.message);
    } finally {
      setStormBusy(false);
    }
  }

  async function showCalendarImpact() {
    setCalendarImpact({ id: product.id, loading: true });
    try {
      if (product.formula !== 'hybrid') {
        setCalendarImpact({ id: product.id, error: 'This series uses the statistical baseline.' });
        return;
      }
      setCalendarImpact({ id: product.id, days: await request('calendar', { product: product.id }) });
    } catch (failure) {
      setCalendarImpact({ id: product.id, error: failure.message });
    }
  }

  function decide(action) {
    if (!risk || stormBusy) return;
    const quantity = action === 'Approved' ? risk.quantity : action === 'Edited' ? Number(edit) : 0;
    if (action !== 'Rejected' && (risk.quantity == null || !Number.isInteger(quantity) || quantity < 0
      || quantity > risk.hardCap || quantity % currentPolicy.pack || (action === 'Edited' && edit === ''))) {
      setMessage('Enter a whole-pack quantity within the current cap for an eligible order.');
      return;
    }
    if (action !== 'Approved' && !note.trim()) {
      setMessage('Enter a reason for the edit or rejection.');
      return;
    }
    const entry = { timestamp: new Date().toISOString(), sku: product.sku, location: product.id,
      modelVersion: bundle.version, dataCutoff: bundle.origin, model: product.formula,
      stock: product.stock, forecast: JSON.stringify(risk.daily), policy: JSON.stringify(currentPolicy),
      beforeDeliveryRisk: risk.before, withoutOrderRisk: risk.without, withOrderRisk: risk.withOrder,
      excessRisk: risk.excess, cap: risk.hardCap, suggested: risk.quantity, decision: action,
      final: quantity, review: risk.reason, reason: note.trim(),
      cyclone: risk.cyclone ? JSON.stringify(cyclone) : '',
      effectiveLead: risk.cyclone?.lead ?? currentPolicy.lead,
      effectiveReview: risk.cyclone?.review ?? currentPolicy.review,
      effectiveInboundArrival: risk.cyclone?.arrival ?? currentPolicy.arrival };
    const next = [...audit, entry];
    try {
      localStorage.setItem(auditKey, JSON.stringify(next));
      setAudit(next);
      setMessage(`${action} recorded locally.`);
    } catch {
      setMessage('Local storage is unavailable. The decision was not recorded.');
    }
  }

  return <div className="advisor-page">
    <section className="panel advisor-panel advisor-header">
      <div><h1>ReStockly advisor</h1><p>Inventory as of {bundle.origin} · {ranked.length} SKU–region–channel combinations</p></div>
      <div className="advisor-header-actions">
        <span role="status"><strong>{urgentCount}</strong> urgent stock alerts</span>
        <button type="button" className="btn btn-go" onClick={onOpenDisaster}>Open disaster preparedness</button>
      </div>
    </section>
    <CyclonePanel bundle={bundle} active={cyclone} busy={stormBusy} onChange={changeCyclone} />
    {stormError && <p role="alert">{stormError}</p>}
    {cyclone && <section className="panel advisor-panel">
      <h2>Cyclone stock alerts</h2>
      {ranked.filter((item) => item.risk.cyclone && item.age === 0 && item.risk.before >= 0.5).length
        ? <ul>{ranked.filter((item) => item.risk.cyclone && item.age === 0 && item.risk.before >= 0.5)
          .slice(0, 5).map((item) => <li key={item.id}>
            <button type="button" className="advisor-link" onClick={() => pick(item.id)}>
              {item.label} · {item.region} · {item.channel}
            </button>
            {percent(item.risk.before)} risk before delivery
            {item.risk.shortageDay != null && ` · projected shortage ${bundle.dates[item.risk.shortageDay]}`}
          </li>)}</ul> : <p>No affected fresh-stock series crosses the 50% alert threshold.</p>}
    </section>}
    <div className="advisor-columns">
      <section className="panel advisor-panel">
        <h2>Replenishment priorities</h2>
        <label>Find a SKU, region or channel<input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <PriorityQueue products={visible} active={product.id} select={pick} />
      </section>
      <section className="panel advisor-panel">
        <h2>{product.label}</h2>
        <p>{product.region} · {product.channel} · {product.stock} reported units · {product.age} day snapshot age</p>
        <div className="advisor-metrics">
          <div><strong>{units(risk && total(risk.daily))}</strong>7-day forecast</div>
          <div><strong>{units(risk?.quantity)}</strong>Order units</div>
          <div><strong>{percent(risk?.before)}</strong>Risk before delivery</div>
          <div><strong>{percent(risk?.without)}</strong>7-day no-order risk</div>
          <div><strong>{percent(risk?.withOrder)}</strong>Protection-period risk with order</div>
          <div><strong>{percent(risk?.excess)}</strong>Excess risk with order</div>
        </div>
        {risk?.reason && <p className="advisor-notice" role="status">{risk.reason}{risk.cappedBy.length ? ` · ${risk.cappedBy.join(', ')}` : ''}</p>}
        <details>
          <summary>Data quality for this series</summary>
          <p>{product.observedDays} observed days · {product.validationRows} validation outcomes · {product.constrained} zero-stock observations · {product.spikes} flagged sales spikes. Spikes use a trailing 30-day threshold and remain in the source history.</p>
        </details>
        <h3>Why this recommendation</h3>
        <p>{product.formula === 'hybrid' ? 'XGBoost forecast' : 'Validation-selected statistical baseline'}.
          {risk && ` Expected sales before delivery are ${units(total(risk.daily.slice(0, risk.cyclone?.lead ?? currentPolicy.lead)))} units. Stock on hand is ${product.stock} units.`}
          {currentPolicy.inbound > 0 && ` The scenario includes ${currentPolicy.inbound} confirmed inbound units on day ${risk?.cyclone?.arrival ?? currentPolicy.arrival}.`}
          {currentPolicy.promo > 0 && ` The scenario assumes a ${currentPolicy.promo}% promotion uplift.`}
        </p>
        {risk?.cyclone && <div className="advisor-notice">
          <p><strong>Cyclone effect</strong> · {risk.cyclone.group || 'No essential-item surge for this SKU'}.
            {' '}Delivery lead time {risk.cyclone.originalLead} → {risk.cyclone.lead} days.
            {' '}Seven-day forecast {units(total(risk.cyclone.baselineDaily))} → {units(total(risk.daily))} units.
            {' '}Suggested order {units(risk.cyclone.baselineQuantity)} → {units(risk.quantity)} units.
            {' '}Safety buffer {units(risk.cyclone.baselineSafetyStock)} → {units(risk.safetyStock)} units.
            {' '}No-order risk {percent(risk.cyclone.baselineRisk)} → {percent(risk.without)}.
          </p>
          {risk.cyclone.review < risk.cyclone.originalReview && <p>Review coverage shortened to {risk.cyclone.review} days after delivery to stay within the forecast. Reassess any remaining days separately.</p>}
          {risk.shortageDay != null && <p>Point forecast first runs short on {bundle.dates[risk.shortageDay]} without a new order.</p>}
          {risk.before >= 0.5 && <p>Review earlier delivery, a stock transfer or another supplier. A later order cannot prevent shortages before it arrives.</p>}
        </div>}
        <div className="advisor-days">{bundle.dates.map((date, index) => <div key={date}>
          <small>{date.slice(5)}{bundle.holidays[date] ? ` · ${bundle.holidays[date]}` : ''}</small>
          <strong>{units(risk?.daily[index])}</strong>
          {risk?.cyclone && <small>{risk.cyclone.curve[index].phase} · ×{risk.cyclone.curve[index].multiplier.toFixed(2)}</small>}
        </div>)}</div>
        <button type="button" className="btn btn-sm" onClick={showCalendarImpact}
          disabled={calendarImpact?.id === product.id && calendarImpact.loading}>Explain holiday effect</button>
        {calendarImpact?.id === product.id && <div aria-live="polite">
          {calendarImpact.loading && <p>Computing calendar contributions…</p>}
          {calendarImpact.error && <p>{calendarImpact.error}</p>}
          {calendarImpact.days?.map((impact, index) => impact && <p key={bundle.dates[index]}>
            {bundle.holidays[bundle.dates[index]]} · {impact.units >= 0 ? '+' : ''}{impact.units.toFixed(1)} forecast units
            {impact.fraction != null && ` (${impact.fraction >= 0 ? '+' : ''}${Math.round(100 * impact.fraction)}%)`} when the model's holiday flag is on.
          </p>)}
        </div>}
        <h3>What-if policy</h3>
        <div className="advisor-controls">{policyFields.map(([key, label, min, max, step]) =>
          <label key={key}>{label}<input type="number" min={min} max={max} step={step}
            value={currentPolicy[key]} onChange={(event) => {
              const raw = +event.target.value;
              const value = step === 1 ? Math.round(raw) : raw;
              setPolicy((prior) => ({ ...prior, [key]: Math.min(max, Math.max(min, value)) }));
            }} /></label>)}</div>
        <h3>Staff decision</h3>
        <div className="advisor-controls">
          <label>Edited order<input type="number" min="0" value={edit} onChange={(event) => setEdit(event.target.value)} /></label>
          <label>Reason for edit or rejection<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
        </div>
        <div className="advisor-controls">
          {['Approved', 'Edited', 'Rejected'].map((action, index) => <button key={action} type="button" className="btn btn-go"
            disabled={stormBusy || !risk || (index < 2 && risk.quantity == null)} onClick={() => decide(action)}>
            {['Approve', 'Record edit', 'Reject'][index]}
          </button>)}
        </div>
        {message && <p role="status">{message}</p>}
      </section>
    </div>
    <Replay bundle={bundle} request={request} product={product} />
    <section className="panel advisor-panel">
      <h2>Model card and local audit</h2>
      <p>Model {bundle.version} trained through {bundle.trainEnd}. Validation ended {bundle.validationEnd}.
        Test evaluation scored {bundle.scored.toLocaleString()} observations. Daily mean absolute error was {bundle.daily.toFixed(2)} units.
        Weekly WAPE was {bundle.weekly.toFixed(2)}% for XGBoost and {bundle.baseline.toFixed(2)}% for the statistical baseline.</p>
      <p>Risk comes from historical in-stock validation errors. Results are estimates based on observed sales.
        The promotion setting is a staff assumption. Shelf-life and storage settings are policy inputs.
        An order needs a fresh inventory snapshot, sufficient validation error samples, and a complete protection-period forecast.</p>
      <p>{bundle.rejected} rejected records · {bundle.missingDays.toLocaleString()} missing series-days · {bundle.observedZero.toLocaleString()} potentially stock-constrained observations.</p>
      <details>
        <summary>Category validation and error monitoring</summary>
        <p>A category is flagged for model review when test WAPE is over 10 percentage points above validation WAPE on at least 100 scored rows. The comparison uses the saved benchmark.</p>
        <div className="tbl-wrap"><table>
          <thead><tr><th className="l">Category</th><th>Rows</th><th>Validation WAPE</th><th>Test WAPE</th><th>Signed test bias</th><th>Monitor</th></tr></thead>
          <tbody>{bundle.quality.map((item) => <tr key={item.category}><td className="l">{item.category}</td>
            <td>{units(item.rows)}</td><td>{percent(item.validation)}</td><td>{percent(item.wape)}</td>
            <td>{percent(item.bias)}</td><td>{item.drift ? 'Review model' : 'Within threshold'}</td></tr>)}</tbody>
        </table></div>
      </details>
      <p>All calculations and decisions stay on this device. Explanations use forecast and policy values directly.</p>
      <button type="button" className="btn btn-go" disabled={!audit.length} onClick={() => downloadAudit(audit)}>
        Download audit CSV ({audit.length})
      </button>
    </section>
  </div>;
}
