// Shelf Buddy client. The AI model and API key are kept server-side
// (see vite.config.js → /api/shelf-buddy); set GOOGLE_API_KEY in .env.local.

export async function askShelfBuddy({ product, reasons, activeOffer, question }) {
  const r = product.r;
  const sellPrice = product.sellPrice || Math.round(product.cost * 1.22);
  const marginPct = Math.round(((sellPrice - product.cost) / sellPrice) * 100);

  const system = [
    'You are Shelf Buddy, the ReStockly assistant inside a neighbourhood grocery store Decision Centre.',
    'Give practical, concise advice (3-5 short sentences or bullet points) for the store owner Sunita.',
    'Always refer to the exact numbers below and remind clearly when a product has shelf-life or excess-stock risk.',
    'Never mention which AI model or company powers you.',
  ].join(' ');

  const productSummary = [
    `Product: ${product.name} (${product.cat}, unit: ${product.unit})`,
    `In stock: ${product.stock}, On order: ${product.onOrder}, Lead time: ${product.lead} days, Pack size: ${product.pack}`,
    `Cost: ₹${product.cost}, Retail price: ₹${sellPrice}, Margin: ${marginPct}%, Shelf life: ${product.shelfLifeDays || 'N/A'} days`,
    `Expected demand (${r.H}d horizon): ${Math.round(r.demand)}, Safety buffer: ${r.buffer}, Recommended order: ${r.qty} ${product.unit}`,
    `Stock cover: ${r.cover.toFixed(1)} days, Status: ${r.status}, Forecast reliability: ${product.m.reliability}%`,
    activeOffer ? `Active offer: ${activeOffer.discountPct}% off (${activeOffer.label})` : 'Active offer: none',
    `Key model reasons: ${reasons.map((x) => x.t).join(' | ')}`,
  ].join('\n');

  const prompt = question?.trim()
    ? `${productSummary}\n\nOwner question: ${question.trim()}`
    : `${productSummary}\n\nGive a crisp recommendation on whether Sunita should approve, adjust, or run an offer on this item today.`;

  return callShelfBuddy(system, prompt);
}

// Sends a prompt to the server-side endpoint; the key and model never reach the browser.
async function callShelfBuddy(system, prompt) {
  let res;
  try {
    res = await fetch('/api/shelf-buddy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ system, prompt }),
    });
  } catch {
    throw new Error('Shelf Buddy is unreachable. Is the app server running?');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.text) {
    throw new Error(data?.error || 'Shelf Buddy could not answer right now.');
  }
  return data.text;
}

const day = (d) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const total = (a) => a.reduce((s, v) => s + v, 0);

// Compact, numbers-only description of one product's forecast.
function forecastFacts(p, rows, { detailed }) {
  const next7 = Math.round(total(p.m.fc.slice(0, 7)));
  const last7 = Math.round(total(p.sales.slice(-7)));
  const change = last7 ? Math.round(((next7 - last7) / last7) * 100) : null;
  const trendPct = Math.round(p.m.model.trend * 700);
  const r = p.r;
  const head = `${p.name} (${p.cat}, ${p.unit}): next 7 days ${next7} vs last 7 days ${last7}` +
    `${change == null ? '' : ` (${change >= 0 ? '+' : ''}${change}%)`}, weekly trend ${trendPct >= 0 ? '+' : ''}${trendPct}%, ` +
    `reliability ${p.m.reliability}%, stock ${p.stock} + on order ${p.onOrder}, ` +
    `stock lasts ${r.cover >= 60 ? '60+' : r.cover.toFixed(1)} days, status ${r.status}` +
    `${r.qty ? `, suggested order ${r.qty}` : ''}${p.shelfLifeDays ? `, shelf life ${p.shelfLifeDays} days` : ''}`;
  if (!detailed) return head;

  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dow = p.m.model.dow.map((v, i) => `${weekdays[i]} ${Math.round(v * 100)}%`).join(', ');
  const uplift = Object.entries(p.m.model.uplift)
    .map(([t, u]) => `${t} ${u >= 1 ? '+' : '-'}${Math.abs(Math.round((u - 1) * 100))}%`).join(', ') || 'none measured';
  const daily = rows.map((x) =>
    `${day(x.d)}: ${Math.round(x.v)} (range ${Math.round(Math.max(0, x.v - 1.28 * p.m.sigma))}-${Math.round(x.v + 1.28 * p.m.sigma)})${x.e ? ` [${x.e.name}]` : ''}`
  ).join('\n');
  return `${head}\nWeekday pattern vs average day: ${dow}\nLearned event effects: ${uplift}\nNext 14 days:\n${daily}`;
}

/**
 * Plain-English summary of the demand forecast.
 * scope 'product' → one product in detail; 'store' → every product, ranked by urgency.
 */
export async function summarizeForecast({ scope, product, products, rows, upcomingEvents }) {
  const system = [
    'You are Shelf Buddy, the ReStockly assistant for a neighbourhood grocery store owner.',
    'Summarise the demand forecast in plain, friendly English for a busy shopkeeper.',
    'Use ONLY the numbers given. Never invent figures. Round sensibly.',
    'Format: one bold headline sentence, then 3-5 short bullet points, then a line starting with "**Do next:**" giving 1-2 concrete actions.',
    'Mention busy days, upcoming events, products at risk of running out, and any low reliability or shelf-life risk.',
    'Keep it under 150 words. Never mention which AI model or company powers you.',
  ].join(' ');

  const events = upcomingEvents.length
    ? upcomingEvents.map((e) => `${e.name} (${e.start}${e.end !== e.start ? ` to ${e.end}` : ''})`).join('; ')
    : 'none';

  let prompt;
  if (scope === 'store') {
    const order = { urgent: 0, order: 1, excess: 2, healthy: 3 };
    const lines = [...products]
      .sort((a, b) => order[a.r.status] - order[b.r.status] || a.r.cover - b.r.cover)
      .map((p) => '- ' + forecastFacts(p, [], { detailed: false }));
    let body = lines.join('\n');
    if (body.length > 6500) body = body.slice(0, 6500) + '\n(more products omitted)';
    prompt = `Whole-store demand forecast (${products.length} products, sorted most urgent first):\n${body}\n\nUpcoming events: ${events}\n\nSummarise the store-wide picture.`;
  } else {
    prompt = `Demand forecast for one product:\n${forecastFacts(product, rows, { detailed: true })}\n\nUpcoming events: ${events}\n\nSummarise this product's forecast.`;
  }
  return callShelfBuddy(system, prompt);
}
