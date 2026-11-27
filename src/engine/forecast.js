import { HIST_DAYS, dateAt, iso } from '../data/initialData.js';
import { avg, clamp, fmtCover, fmtD, pct, sum } from '../utils/format.js';

const Z = { 0.9: 1.28, 0.95: 1.65, 0.98: 2.05 };

export const HDATES = Array.from({ length: HIST_DAYS }, (_, i) => dateAt(i - HIST_DAYS));

export function eventOn(d, events) {
  const k = iso(d);
  return events.find((e) => k >= e.start && k <= e.end) || null;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashId(str) {
  let h = 20261127;
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  }
  return h;
}

export function generateProductSales(p, events, rng) {
  const dowTrue = [p.w * 0.95, 0.9, 0.92, 0.95, 0.97, 1 + (p.w - 1) * 0.45, p.w];
  const gauss = () => {
    let u = 0;
    while (!u) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  };
  return HDATES.map((d, i) => {
    const e = eventOn(d, events);
    const mean =
      p.base *
      (1 + p.t * i) *
      dowTrue[d.getUTCDay()] *
      (e ? p.sens[e.type] || 1 : 1);
    return Math.max(0, Math.round(mean * Math.exp(0.17 * gauss() - 0.0145)));
  });
}

export function generateHistory(products, events) {
  const rng = mulberry32(20261127);
  return products.map((p) => ({
    ...p,
    sales: generateProductSales(p, events, rng),
  }));
}

export function createStoreProduct(marketItem, initialStock, events, settings) {
  const rng = mulberry32(hashId(marketItem.id));
  const baseProduct = {
    id: marketItem.id,
    name: marketItem.name,
    emo: marketItem.emo,
    cat: marketItem.cat,
    unit: marketItem.unit,
    stock: initialStock,
    onOrder: 0,
    lead: marketItem.lead,
    pack: marketItem.pack,
    cost: marketItem.cost,
    sellPrice: marketItem.sellPrice,
    shelfLifeDays: marketItem.shelfLifeDays,
    base: marketItem.base,
    w: marketItem.w,
    t: marketItem.t,
    sens: marketItem.sens,
  };
  const sales = generateProductSales(baseProduct, events, rng);
  const withSales = { ...baseProduct, sales };
  const m = analyse(withSales, events);
  const withModel = { ...withSales, m };
  return { ...withModel, r: recommend(withModel, settings) };
}

// Forecast model: weekday pattern × level × trend × learned event uplift
export function fitModel(sales, dates, events) {
  const n = sales.length;
  const win = Math.min(56, n);
  const evs = dates.map((d) => eventOn(d, events));
  const s7 = Array(7).fill(0);
  const c7 = Array(7).fill(0);
  let tot = 0;
  let tc = 0;

  for (let i = n - win; i < n; i++) {
    if (evs[i]) continue;
    const k = dates[i].getUTCDay();
    s7[k] += sales[i];
    c7[k]++;
    tot += sales[i];
    tc++;
  }

  const mean = tot / Math.max(tc, 1) || 0.01;
  const dow = s7.map((s, k) => (c7[k] ? Math.max(0.3, s / c7[k] / mean) : 1));
  const ds = sales.map((s, i) => s / dow[dates[i].getUTCDay()]);

  const acc = {};
  for (let i = 0; i < n; i++) {
    const e = evs[i];
    if (!e) continue;
    let bs = 0;
    let bc = 0;
    for (let j = Math.max(0, i - 10); j <= Math.min(n - 1, i + 10); j++) {
      if (!evs[j]) {
        bs += ds[j];
        bc++;
      }
    }
    if (!bc || bs <= 0) continue;
    const a = (acc[e.type] ??= { s: 0, b: 0, days: 0, names: new Set() });
    a.s += ds[i];
    a.b += bs / bc;
    a.days++;
    a.names.add(e.name);
  }

  const uplift = {};
  for (const t in acc) uplift[t] = clamp(acc[t].s / acc[t].b, 0.7, 3);

  const clean = ds.map((v, i) =>
    evs[i] && uplift[evs[i].type] ? v / uplift[evs[i].type] : v
  );

  let xs = 0;
  let ys = 0;
  let xx = 0;
  let xy = 0;
  let c = 0;
  for (let i = n - win; i < n; i++) {
    const x = i - (n - win);
    xs += x;
    ys += clean[i];
    xx += x * x;
    xy += x * clean[i];
    c++;
  }
  const slope = (c * xy - xs * ys) / (c * xx - xs * xs || 1);
  const trend = clamp(slope / (ys / c || 0.01), -0.006, 0.006);
  const level = Math.max(0.05, avg(clean.slice(-14)) * (1 + trend * 6.5));
  return { dow, uplift, upliftInfo: acc, trend, level };
}

export function predict(m, date, h, events) {
  const e = eventOn(date, events);
  const u = e ? (m.uplift[e.type] ?? 1) : 1;
  return Math.max(0, m.level * (1 + m.trend * (h + 1)) * m.dow[date.getUTCDay()] * u);
}

export function analyse(p, events) {
  const n = p.sales.length;
  const BT = 14;
  // back-test: fit without the last 14 days, then compare with what really sold
  const bt = fitModel(p.sales.slice(0, n - BT), HDATES.slice(0, n - BT), events);
  const btPred = Array.from({ length: BT }, (_, h) =>
    predict(bt, HDATES[n - BT + h], h, events)
  );
  const actual = p.sales.slice(-BT);
  const err = actual.map((a, i) => a - btPred[i]);
  const sigma = Math.max(0.6, Math.sqrt(avg(err.map((e) => e * e))));
  const wape = sum(err.map(Math.abs)) / Math.max(1, sum(actual));
  const model = fitModel(p.sales, HDATES, events);
  const fc = Array.from({ length: 60 }, (_, h) => predict(model, dateAt(h), h, events));
  return {
    model,
    btPred,
    sigma,
    wape,
    reliability: clamp(Math.round(100 * (1 - wape)), 40, 98),
    fc,
  };
}

export function recommend(p, settings) {
  const { fc, sigma } = p.m;
  const L = p.lead;
  const H = L + settings.review;
  const demand = sum(fc.slice(0, H));
  const buffer = Math.ceil(Z[settings.service] * sigma * Math.sqrt(H));
  const need = demand + buffer - p.stock - p.onOrder;
  const qty = need > 0 ? Math.ceil(need / p.pack) * p.pack : 0;

  let s = p.stock;
  let cover = 60;
  for (let h = 0; h < 60; h++) {
    if (h === L) s += p.onOrder; // anything on order lands after the delivery time
    if (s < fc[h]) {
      cover = h + (fc[h] > 0 ? s / fc[h] : 0);
      break;
    }
    s -= fc[h];
  }

  let status;
  if (cover <= L) status = 'urgent';
  else if (qty > 0) status = 'order';
  else if (cover > settings.excess) status = 'excess';
  else status = 'healthy';

  const runout = cover < 60 ? dateAt(Math.floor(cover)) : null;
  return {
    L,
    H,
    demand,
    buffer,
    need,
    qty,
    cover,
    status,
    runout,
    demandToday: fc[0],
    cost: qty * p.cost,
  };
}

export function recomputeProducts(products, events, settings, refit = false) {
  return products.map((p) => {
    const m = refit || !p.m ? analyse(p, events) : p.m;
    const withModel = { ...p, m };
    return { ...withModel, r: recommend(withModel, settings) };
  });
}

export function analyzeOffer(p) {
  const sellPrice = p.sellPrice || Math.round(p.cost * 1.22);
  const unitProfit = sellPrice - p.cost;
  const marginPct = sellPrice > 0 ? unitProfit / sellPrice : 0;
  const demand14 = sum(p.m.fc.slice(0, 14));
  const avgDailyDemand = demand14 / 14;
  const shelfLifeDays = p.shelfLifeDays || 90;
  const cover = p.r.cover;
  const shelfRatio = cover / Math.max(shelfLifeDays, 1);

  const isExcess = p.r.status === 'excess';
  const shelfRisk = shelfRatio >= 0.75 ? 'high' : shelfRatio >= 0.45 ? 'medium' : 'low';
  const supplyPressure =
    isExcess ? 'oversupplied' : cover > 14 ? 'comfortable' : cover <= p.lead ? 'scarce' : 'balanced';

  let recommendedDiscount = 0;
  let recommendedTag = 'Keep full price';
  let offerReason = 'Stock and demand are well balanced right now.';

  if (isExcess && shelfRisk !== 'low') {
    recommendedDiscount = Math.min(20, Math.max(10, Math.floor(marginPct * 65)));
    recommendedTag = 'Clearance & freshness';
    offerReason = `Over ${Math.round(cover)} days of stock vs ${shelfLifeDays}-day shelf life.`;
  } else if (isExcess) {
    recommendedDiscount = marginPct >= 0.25 ? 15 : 10;
    recommendedTag = 'Too much stock';
    offerReason = `Covers ${fmtCover(cover)} of sales — discounting frees shelf space and cash.`;
  } else if (shelfRisk === 'high') {
    recommendedDiscount = marginPct >= 0.16 ? 10 : 5;
    recommendedTag = 'Short shelf life';
    offerReason = `Stock lasts ~${fmtCover(cover)}, close to its ${shelfLifeDays}-day shelf life.`;
  } else if (cover > 14 && marginPct >= 0.2) {
    recommendedDiscount = 10;
    recommendedTag = 'Margin-safe boost';
    offerReason = `Healthy ${Math.round(marginPct * 100)}% margin gives room for a traffic-building offer.`;
  } else if (p.r.status === 'urgent') {
    offerReason = 'Running out soon — hold full price and restock first.';
  }

  const eligible = isExcess || shelfRisk !== 'low' || (cover > 14 && marginPct >= 0.2);

  return {
    sellPrice,
    unitProfit,
    marginPct,
    demand14,
    avgDailyDemand,
    shelfLifeDays,
    shelfRatio,
    shelfRisk,
    supplyPressure,
    isExcess,
    eligible,
    recommendedDiscount,
    recommendedTag,
    offerReason,
  };
}

export function simulateMargin(p, discountPct) {
  const info = analyzeOffer(p);
  const offerPrice = Math.max(0, info.sellPrice * (1 - discountPct / 100));
  const unitProfit = offerPrice - p.cost;
  const marginPct = offerPrice > 0 ? unitProfit / offerPrice : 0;
  const basePromoLift = p.m?.model?.uplift?.promo || 1.2;
  const demandLift = discountPct > 0 ? Math.max(basePromoLift, 1 + (discountPct / 100) * 1.9) : 1;
  const projectedDailySales = info.avgDailyDemand * demandLift;
  const daysToClear = projectedDailySales > 0 ? p.stock / projectedDailySales : 60;
  const daysSaved = Math.max(0, p.r.cover - daysToClear);
  const totalProfitOnStock = unitProfit * p.stock;
  const totalRevenueOnStock = offerPrice * p.stock;
  const breakEvenDiscount = info.sellPrice > 0 ? ((info.sellPrice - p.cost) / info.sellPrice) * 100 : 0;

  let profitHealth = 'healthy';
  if (unitProfit <= 0) profitHealth = 'loss';
  else if (marginPct < 0.1) profitHealth = 'thin';

  return {
    ...info,
    discountPct,
    offerPrice,
    newUnitProfit: unitProfit,
    newMarginPct: marginPct,
    demandLift,
    projectedDailySales,
    daysToClear,
    daysSaved,
    totalProfitOnStock,
    totalRevenueOnStock,
    breakEvenDiscount,
    profitHealth,
  };
}

export function buildReasons(p, events) {
  const r = p.r;
  const m = p.m.model;
  const out = [];
  const seen = new Set();

  for (let h = 0; h < r.H; h++) {
    const d = dateAt(h);
    const e = eventOn(d, events);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    const u = m.uplift[e.type];
    const info = m.upliftInfo[e.type];
    if (u && u > 1.1) {
      const past = info ? [...info.names] : [];
      const ref = past.includes(e.name) ? 'last time' : `at ${past[0] || 'similar events'}`;
      out.push({
        ic: 'cal',
        cls: 'ic-cal',
        t: `${e.name} on ${fmtD(d)}. ${ref[0].toUpperCase() + ref.slice(1)}, ${p.name.split(' (')[0].toLowerCase()} sold about ${pct(u - 1)} more than usual.`,
      });
    }
  }

  const sat = m.dow[6];
  const hasWeekend = Array.from({ length: r.H }, (_, h) => dateAt(h).getUTCDay()).some(
    (k) => k === 6 || k === 0
  );
  if (sat > 1.15 && hasWeekend) {
    out.push({
      ic: 'chart',
      cls: 'ic-chart',
      t: `Saturdays usually sell ${pct(sat - 1)} more than an average day.`,
    });
  }

  const wk = m.trend * 7;
  if (wk > 0.025) {
    out.push({
      ic: 'trend',
      cls: 'ic-trend',
      t: `Sales have been rising by about ${pct(wk)} a week.`,
    });
  }
  if (wk < -0.025) {
    out.push({
      ic: 'down',
      cls: 'ic-trend',
      t: `Sales have been slipping by about ${pct(-wk)} a week.`,
    });
  }

  let stockLine;
  if (r.status === 'urgent') {
    stockLine = {
      ic: 'alert',
      cls: 'ic-alert',
      t: `Current stock (${p.stock} ${p.unit}) will last about ${fmtCover(r.cover)}, but a delivery takes ${p.lead} day${p.lead > 1 ? 's' : ''}.`,
    };
  } else if (r.qty > 0) {
    stockLine = {
      ic: 'box',
      cls: 'ic-box',
      t: `Current stock lasts about ${fmtCover(r.cover)}. This order keeps you covered until your next order on ${fmtD(dateAt(r.H))}.`,
    };
  } else if (r.status === 'excess') {
    stockLine = {
      ic: 'box',
      cls: 'ic-box',
      t: `Stock covers ${fmtCover(r.cover)} of sales. No order needed; a promotion could free up shelf space.`,
    };
  } else {
    stockLine = {
      ic: 'box',
      cls: 'ic-box',
      t: `Stock covers about ${fmtCover(r.cover)}, enough until the next order cycle.`,
    };
  }

  return [...out.slice(0, 3), stockLine];
}
