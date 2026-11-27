export const STATUS = {
  urgent:  { label: 'Runs out soon',  rank: 0 },
  order:   { label: 'Order soon',     rank: 1 },
  healthy: { label: 'Healthy',        rank: 2 },
  excess:  { label: 'Too much stock', rank: 3 },
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const sum = (a) => a.reduce((s, v) => s + v, 0);
export const avg = (a) => (a.length ? sum(a) / a.length : 0);

export const fmtD = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });

export const rup = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
export const n0 = (v) => Math.round(v).toLocaleString('en-IN');
export const pct = (v) => Math.round(v * 100) + '%';

export const fmtCover = (c) =>
  c >= 60
    ? '60+ days'
    : c < 1
      ? 'less than a day'
      : (c < 10 ? c.toFixed(1).replace(/\.0$/, '') : Math.round(c)) + ' days';

export function sortByRisk(a, b) {
  return STATUS[a.r.status].rank - STATUS[b.r.status].rank || a.r.cover - b.r.cover;
}

export const nice = (v) => {
  const p = Math.pow(10, Math.floor(Math.log10(v || 1)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
};

export const topBar = (x, y, w, h, r) =>
  h <= 0
    ? ''
    : `M${x},${y + h}V${y + Math.min(r, h)}Q${x},${y} ${x + Math.min(r, w / 2)},${y}H${x + w - Math.min(r, w / 2)}Q${x + w},${y} ${x + w},${y + Math.min(r, h)}V${y + h}Z`;
