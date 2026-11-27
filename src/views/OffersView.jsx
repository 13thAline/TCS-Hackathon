import React, { useEffect, useMemo, useState } from 'react';
import { analyzeOffer, simulateMargin } from '../engine/forecast';
import { fmtCover, n0, pct, rup } from '../utils/format';
import { ProductCell, StatusBadge } from '../components/Badges';
import { Icon } from '../components/Icon';

const DISCOUNT_PRESETS = [0, 5, 10, 15, 20, 25];
const OFFER_LABELS = ['Clearance deal', 'Freshness push', 'Weekend special', 'Bundle offer'];

export function OffersView({
  products,
  offers,
  selectedOfferProdId,
  onSelectOfferProd,
  onSaveOffer,
  onRemoveOffer,
}) {
  const [filter, setFilter] = useState('recommended');
  const [discountPct, setDiscountPct] = useState(15);
  const [offerLabel, setOfferLabel] = useState('Clearance deal');

  const enriched = useMemo(() => {
    return products
      .map((p) => ({ p, offer: analyzeOffer(p) }))
      .sort((a, b) => {
        if (a.offer.isExcess !== b.offer.isExcess) return a.offer.isExcess ? -1 : 1;
        if (a.offer.shelfRisk !== b.offer.shelfRisk) {
          const rank = { high: 0, medium: 1, low: 2 };
          return rank[a.offer.shelfRisk] - rank[b.offer.shelfRisk];
        }
        return b.offer.recommendedDiscount - a.offer.recommendedDiscount || b.p.r.cover - a.p.r.cover;
      });
  }, [products]);

  const activeIds = Object.keys(offers);
  const excessItems = enriched.filter((x) => x.offer.isExcess);
  const shelfItems = enriched.filter((x) => x.offer.shelfRisk !== 'low');
  const recommendedItems = enriched.filter((x) => x.offer.eligible);

  const visibleList = useMemo(() => {
    if (filter === 'excess') return excessItems;
    if (filter === 'shelf') return shelfItems;
    if (filter === 'active') return enriched.filter((x) => Boolean(offers[x.p.id]));
    if (filter === 'all') return enriched;
    return recommendedItems;
  }, [filter, enriched, excessItems, shelfItems, recommendedItems, offers]);

  const activeProduct = useMemo(() => {
    const found = products.find((p) => p.id === selectedOfferProdId);
    if (found) return found;
    return (recommendedItems[0] || enriched[0])?.p;
  }, [products, selectedOfferProdId, recommendedItems, enriched]);

  useEffect(() => {
    if (!activeProduct) return;
    const existing = offers[activeProduct.id];
    if (existing) {
      setDiscountPct(existing.discountPct);
      setOfferLabel(existing.label || 'Clearance deal');
    } else {
      const info = analyzeOffer(activeProduct);
      setDiscountPct(info.recommendedDiscount || 10);
      setOfferLabel(
        info.shelfRisk !== 'low'
          ? 'Freshness push'
          : info.isExcess
            ? 'Clearance deal'
            : 'Weekend special'
      );
    }
  }, [activeProduct?.id, offers]);

  const sim = useMemo(
    () => (activeProduct ? simulateMargin(activeProduct, discountPct) : null),
    [activeProduct, discountPct]
  );

  const activeOffer = activeProduct ? offers[activeProduct.id] : null;

  // Margin bar widths relative to normal retail price
  const costW = sim ? Math.min(100, (activeProduct.cost / sim.sellPrice) * 100) : 0;
  const discW = sim ? Math.min(100, sim.discountPct) : 0;
  const profitW = sim ? Math.max(0, 100 - costW - discW) : 0;

  return (
    <div className="grid">
      <div className="col">
        <div className="kpis">
          <button
            className="kpi t-lav"
            type="button"
            onClick={() => setFilter('recommended')}
          >
            <Icon name="tag" />
            <strong>{recommendedItems.length}</strong>
            <span>Offer candidates</span>
            <small>based on stock &amp; shelf life</small>
          </button>

          <button className="kpi t-butter" type="button" onClick={() => setFilter('excess')}>
            <Icon name="layers" />
            <strong>{excessItems.length}</strong>
            <span>Too much stock</span>
            <small>excess stock ready to discount</small>
          </button>

          <button className="kpi t-peach" type="button" onClick={() => setFilter('shelf')}>
            <Icon name="alert" />
            <strong>{shelfItems.length}</strong>
            <span>Shelf-life watch</span>
            <small>cover close to expiry window</small>
          </button>

          <button className="kpi t-sage" type="button" onClick={() => setFilter('active')}>
            <Icon name="check" />
            <strong>{activeIds.length}</strong>
            <span>Active offers</span>
            <small>{activeIds.length ? 'live in your store' : 'none published yet'}</small>
          </button>
        </div>

        <section className="panel">
          <div className="panel-head">
            <h2>Offer recommendations</h2>
            <span className="sub">
              Products selected using demand vs supply, shelf life, and available profit margin.
              Click any item to model a discount.
            </span>
          </div>

          <div className="toolbar" style={{ marginBottom: '12px' }}>
            <div className="seg" role="group" aria-label="Filter offer candidates">
              {[
                ['recommended', `Recommended (${recommendedItems.length})`],
                ['excess', `Too much stock (${excessItems.length})`],
                ['shelf', `Shelf-life watch (${shelfItems.length})`],
                ['active', `Active (${activeIds.length})`],
                ['all', `All (${enriched.length})`],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {visibleList.length ? (
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Demand / Supply</th>
                    <th>Shelf life</th>
                    <th>Margin</th>
                    <th>Suggested offer</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleList.map(({ p, offer }) => {
                    const live = offers[p.id];
                    return (
                      <tr
                        key={p.id}
                        className={activeProduct?.id === p.id ? 'is-sel' : undefined}
                        onClick={() => onSelectOfferProd(p.id)}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <ProductCell product={p} />
                            {live && <span className="offer-pill">{live.discountPct}% off</span>}
                          </div>
                        </td>
                        <td>
                          <b>{offer.avgDailyDemand.toFixed(1)}/day</b>
                          <br />
                          <span className="note">
                            {p.stock} in stock · {fmtCover(p.r.cover)}
                          </span>
                        </td>
                        <td>
                          <b>{offer.shelfLifeDays} days</b>
                          <br />
                          <span
                            className="note"
                            style={{
                              color:
                                offer.shelfRisk === 'high'
                                  ? 'var(--peach-700)'
                                  : offer.shelfRisk === 'medium'
                                    ? 'var(--butter-700)'
                                    : undefined,
                            }}
                          >
                            {offer.shelfRisk === 'high'
                              ? 'High expiry risk'
                              : offer.shelfRisk === 'medium'
                                ? 'Watch freshness'
                                : 'Safe window'}
                          </span>
                        </td>
                        <td>
                          <b>{rup(offer.unitProfit)}</b>
                          <br />
                          <span className="note">{pct(offer.marginPct)} margin</span>
                        </td>
                        <td>
                          {offer.recommendedDiscount > 0 ? (
                            <span className="num-pill">{offer.recommendedDiscount}% off</span>
                          ) : (
                            <span className="num-pill zero">Hold</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={p.r.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <b>No products in this filter</b>
              Switch tabs above to inspect all products or active offers.
            </div>
          )}
        </section>
      </div>

      {activeProduct && sim && (
        <aside className="dc">
          <section className="panel" aria-labelledby="offerAnalysisTitle">
            <div className="dc-head">
              <h2 id="offerAnalysisTitle">Profit margin analysis</h2>
              <span className="trust">
                <Icon name="tag" size={16} sw={2} />
                {sim.recommendedTag}
              </span>
            </div>

            <div style={{ height: '14px' }} />

            <div className={`rec ${sim.isExcess ? 'is-none' : sim.shelfRisk === 'high' ? 'is-urgent' : ''}`}>
              <div className="kicker">
                <Icon name="spark" size={18} sw={2} />
                {activeOffer
                  ? `Active offer: ${activeOffer.discountPct}% off (${activeOffer.label})`
                  : sim.recommendedDiscount > 0
                    ? `Suggested: ${sim.recommendedDiscount}% off`
                    : 'No discount needed'}
              </div>
              <h3>{activeProduct.name}</h3>
              <div className="big-emo" aria-hidden="true">
                {activeProduct.emo}
              </div>
              <div className="qty">
                {discountPct > 0 ? `${discountPct}% off` : rup(sim.sellPrice)}
              </div>
              <p>{sim.offerReason}</p>
            </div>

            <div style={{ height: '18px' }} />

            <h4>Demand, supply &amp; shelf life</h4>
            <div className="offer-grid">
              <div className="offer-metric">
                <span>14-day demand</span>
                <b>{n0(sim.demand14)}</b>
                <small>{sim.avgDailyDemand.toFixed(1)}/day avg</small>
              </div>
              <div className={`offer-metric ${sim.isExcess ? 'is-warn' : ''}`}>
                <span>Current supply</span>
                <b>{activeProduct.stock}</b>
                <small>lasts {fmtCover(activeProduct.r.cover)}</small>
              </div>
              <div
                className={`offer-metric ${
                  sim.shelfRisk === 'high'
                    ? 'is-loss'
                    : sim.shelfRisk === 'medium'
                      ? 'is-warn'
                      : 'is-good'
                }`}
              >
                <span>Shelf life</span>
                <b>{sim.shelfLifeDays}d</b>
                <small>
                  {Math.round(Math.min(100, sim.shelfRatio * 100))}% of life needed
                </small>
              </div>
            </div>

            <h4>Simulate offer discount</h4>
            <div className="chips">
              {DISCOUNT_PRESETS.map((pctVal) => (
                <button
                  key={pctVal}
                  type="button"
                  className="chip"
                  aria-pressed={discountPct === pctVal}
                  onClick={() => setDiscountPct(pctVal)}
                >
                  {pctVal === 0 ? 'Full price' : `${pctVal}% off`}
                </button>
              ))}
            </div>

            <div className="slider-row">
              <label className="sr" htmlFor="discountSlider">
                Discount percentage
              </label>
              <input
                id="discountSlider"
                type="range"
                min="0"
                max="40"
                step="1"
                value={discountPct}
                onChange={(e) => setDiscountPct(Number(e.target.value))}
              />
              <b style={{ fontFamily: 'var(--display)', minWidth: '48px', textAlign: 'right' }}>
                {discountPct}%
              </b>
            </div>

            <div className="maths" style={{ marginBottom: '14px' }}>
              <h4 style={{ marginBottom: '4px' }}>Unit price &amp; margin breakdown</h4>
              <div className="mrow-label">
                <span>Retail price: {rup(sim.sellPrice)}</span>
                <span>Cost: {rup(activeProduct.cost)}</span>
              </div>
              <div className="margin-bar">
                <span className="mb-cost" style={{ width: `${costW}%` }}>
                  {costW > 18 ? `Cost ${rup(activeProduct.cost)}` : ''}
                </span>
                {sim.newUnitProfit > 0 ? (
                  <span
                    className={sim.profitHealth === 'thin' ? 'mb-thin' : 'mb-profit'}
                    style={{ width: `${profitW}%` }}
                  >
                    {profitW > 14 ? `+${rup(sim.newUnitProfit)}` : ''}
                  </span>
                ) : null}
                {discW > 0 && (
                  <span className="mb-disc" style={{ width: `${discW}%` }}>
                    {discW > 12 ? `-${discountPct}%` : ''}
                  </span>
                )}
              </div>
              <div className="mrow-label">
                <span>
                  Offer price: <b>{rup(sim.offerPrice)}</b>
                </span>
                <span>Break-even max discount: {sim.breakEvenDiscount.toFixed(1)}%</span>
              </div>
            </div>

            <div className="offer-grid">
              <div
                className={`offer-metric ${
                  sim.profitHealth === 'loss'
                    ? 'is-loss'
                    : sim.profitHealth === 'thin'
                      ? 'is-warn'
                      : 'is-good'
                }`}
              >
                <span>Net profit / unit</span>
                <b>{rup(sim.newUnitProfit)}</b>
                <small>{pct(sim.newMarginPct)} margin</small>
              </div>
              <div className="offer-metric">
                <span>Clearance time</span>
                <b>{fmtCover(sim.daysToClear)}</b>
                <small>
                  {sim.daysSaved >= 1
                    ? `${Math.round(sim.daysSaved)} days faster`
                    : 'same pace'}
                </small>
              </div>
              <div className="offer-metric">
                <span>Est. stock profit</span>
                <b>{rup(sim.totalProfitOnStock)}</b>
                <small>on {activeProduct.stock} units</small>
              </div>
            </div>

            <div style={{ marginBottom: '12px' }}>
              <p className="note" style={{ marginBottom: '6px' }}>
                Offer label for customers
              </p>
              <div className="chips" style={{ marginBottom: 0 }}>
                {OFFER_LABELS.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    className="chip"
                    aria-pressed={offerLabel === lbl}
                    onClick={() => setOfferLabel(lbl)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="actions" style={{ gridTemplateColumns: activeOffer ? '1.3fr 1fr' : '1fr' }}>
              <button
                className="btn btn-go"
                type="button"
                disabled={discountPct <= 0}
                style={discountPct <= 0 ? { opacity: 0.5 } : undefined}
                onClick={() =>
                  onSaveOffer(activeProduct, discountPct, offerLabel, sim.newMarginPct)
                }
              >
                <Icon name="tag" size={18} sw={2.2} />
                {activeOffer ? `Update to ${discountPct}% off` : `Put on ${discountPct}% offer`}
              </button>
              {activeOffer && (
                <button
                  className="btn btn-no"
                  type="button"
                  onClick={() => onRemoveOffer(activeProduct)}
                >
                  <Icon name="x" size={18} sw={2.2} />
                  End offer
                </button>
              )}
            </div>

            <div style={{ height: '12px' }} />
            <div className="final">
              <Icon name="info" size={18} sw={1.8} />
              {sim.profitHealth === 'loss'
                ? 'Warning: this discount sells below cost price.'
                : 'You choose the final offer price before publishing.'}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
