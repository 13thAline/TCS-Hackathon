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
