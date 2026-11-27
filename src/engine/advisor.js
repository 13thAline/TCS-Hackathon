export const total = (values) => values.reduce((sum, value) => sum + value, 0);
export const defaultPolicy = { review: 4, max: 500, pack: 1, shelf: 0, promo: 0, inbound: 0, arrival: 0, service: 0.95 };

function pathOutcome(path, stock, receipts, shelf = 0) {
  const batches = [{ units: stock, expires: Infinity }];
  let expired = 0, missing = 0, shortageDays = 0;
  for (let day = 0; day < path.length; day += 1) {
    const receipt = receipts[day] || 0;
    if (receipt) batches.push({ units: receipt, expires: shelf ? day + shelf : Infinity });
    let demand = path[day];
    for (const batch of batches) {
      if (batch.expires <= day) {
        expired += batch.units;
        batch.units = 0;
      }
      const sold = Math.min(demand, batch.units);
      batch.units -= sold;
      demand -= sold;
    }
    missing += demand;
    shortageDays += Number(demand > 0);
  }
  return { missing, shortageDays, expired, remaining: total(batches.map((batch) => batch.units)) };
}

function atDelivery(quantity, lead, days) {
  return Array.from({ length: days }, (_, day) => day === lead ? quantity : 0);
}

export function assess(product, policy, residuals, forecast = product.forecast) {
  const { stock, age } = product;
  const { lead, review, pack, max, shelf, promo, inbound, arrival, service } = policy;
  const days = lead + review;
  const valid = [lead, review, pack, max, shelf, promo, inbound, arrival].every(Number.isInteger)
    && lead >= 0 && review >= 1 && pack >= 1 && max >= 0 && shelf >= 0 && promo >= 0
    && inbound >= 0 && arrival >= 0 && service > 0 && service <= 1;
  const daily = forecast.map((value) => value * (1 + (valid ? promo : 0) / 100));
  const paths = residuals.map((row) => daily.map((value, i) => Math.max(0, value + row[i])));
  const confirmed = atDelivery(valid ? inbound : 0, arrival, daily.length);
  const cappedBy = [];
  let quantity = null, safetyStock = null, hardCap = 0;
  const eligible = valid && days <= daily.length && lead < daily.length
    && (!shelf || lead + shelf <= daily.length) && age === 0 && paths.length >= 10;
  if (eligible) {
    const protection = paths.map((path) => total(path.slice(0, days))).sort((a, b) => a - b);
    const target = protection[Math.ceil(service * protection.length) - 1];
    safetyStock = Math.max(0, target - total(daily.slice(0, days)));
    const desired = Math.max(0, target - stock - total(confirmed.slice(0, days)));
    const atArrival = pathOutcome(daily.slice(0, lead), stock, confirmed).remaining
      + total(confirmed.slice(lead, lead + shelf));
    const shelfCap = shelf ? Math.max(0, total(daily.slice(lead, lead + shelf)) - atArrival) : Infinity;
    hardCap = Math.floor(Math.min(max, shelfCap) / pack) * pack;
    const rounded = Math.ceil(desired / pack) * pack;
    quantity = Math.min(rounded, hardCap);
    if (rounded > shelfCap) cappedBy.push('shelf life');
    if (rounded > max) cappedBy.push('maximum order');
  }
  const risk = (test) => paths.length >= 10 ? paths.filter(test).length / paths.length : null;
  const before = valid
    ? risk((path) => pathOutcome(path.slice(0, lead), stock, confirmed).missing > 0) : null;
  const without = risk((path) => pathOutcome(path, stock, confirmed).missing > 0);
  const withReceipts = confirmed.map((units, index) => units + (index === lead ? (quantity ?? 0) : 0));
  const periods = Math.min(days, daily.length);
  const withOrder = quantity === null ? null : risk((path) =>
    pathOutcome(path.slice(0, periods), stock, withReceipts).missing > 0);
  const excess = quantity === null ? null : risk((path) => shelf
    ? pathOutcome(path.slice(0, lead + shelf), stock, withReceipts).remaining
      > pathOutcome(path.slice(0, lead + shelf), stock, confirmed).remaining
    : pathOutcome(path, stock, withReceipts).remaining > (total(daily) / daily.length) * review);
  const reason = !valid ? 'Invalid policy inputs' : age > 0 ? 'Stock snapshot needs confirmation'
    : days > daily.length || lead >= daily.length ? 'Outside the seven-day forecast'
    : shelf && lead + shelf > daily.length ? 'Shelf-life window exceeds forecast'
    : paths.length < 10 ? 'Insufficient validation history'
    : cappedBy.length ? 'Quantity limited by policy'
    : product.validationRows < 21 ? 'Limited series validation' : '';
  const shortageDay = daily.findIndex((_, day) =>
    pathOutcome(daily.slice(0, day + 1), stock, confirmed).missing > 0);
  return { daily, quantity, safetyStock, hardCap, cappedBy, before, without, withOrder, excess, reason,
    shortageDay: shortageDay < 0 ? null : shortageDay };
}

export function compareWindows(windows, productById, residualFor) {
  const summary = { candidates: windows.length, windows: 0, ordered: 0, actualZero: 0, actualReceipts: 0,
    historical: { shortageDays: 0, missing: 0, remaining: 0 },
    advisor: { shortageDays: 0, missing: 0, remaining: 0 } };
  for (const row of windows) {
    const item = productById.get(row.id);
    const product = { ...item, stock: row.stock, age: 0 };
    const policy = { ...defaultPolicy, lead: row.lead };
    const { quantity } = assess(product, policy, residualFor(item), row.forecast);
    if (quantity === null) continue;
    const historical = pathOutcome(row.actual, row.stock, row.receipts);
    const advisor = pathOutcome(row.actual, row.stock, atDelivery(quantity, row.lead, row.actual.length));
    for (const key of Object.keys(summary.historical)) {
      summary.historical[key] += historical[key];
      summary.advisor[key] += advisor[key];
    }
    summary.windows += 1;
    summary.ordered += quantity;
    summary.actualZero += row.zero;
    summary.actualReceipts += total(row.receipts);
  }
  return summary;
}

export function residualFor(bundle, product) {
  const groups = bundle.residuals[product.formula];
  const paths = groups[product.category]?.length >= 10 ? groups[product.category] : groups.all;
  const step = Math.max(1, Math.ceil(paths.length / 128));
  return paths.filter((_, index) => index % step === 0);
}
