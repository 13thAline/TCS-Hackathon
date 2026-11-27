import { assess } from './advisor.js';

const DAY = 86_400_000;
const dateNumber = (date) => Date.parse(date + 'T00:00:00Z') / DAY;
const phases = {
  '-3': ['Early preparation', 0.35],
  '-2': ['Preparation surge', 0.8],
  '-1': ['Peak preparation', 1],
  '0': ['Landfall', -0.6],
  '1': ['Disrupted trading', -0.3],
  '2': ['Recovery rebound', 0.45],
  '3': ['Recovery', 0.2],
};

const demoWeather = [
  ['Cloudy', 28, 3], ['Rain bands approach', 42, 22], ['Heavy rain and strong gusts', 68, 61],
  ['Simulated landfall', 115, 136], ['Heavy rain and easing wind', 79, 88],
  ['Scattered showers', 44, 25], ['Clearing', 23, 4],
];

export function simulatedCyclone(forecastDates, today = new Date()) {
  const localDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = demoWeather.map(([condition, gustKmh, rainMm], index) => ({
    date: new Date(localDay + (index + 1) * DAY).toISOString().slice(0, 10),
    replayDate: forecastDates[index], condition, gustKmh, rainMm,
  }));
  const landfall = days[3];
  return {
    days,
    event: {
      source: 'simulation', landfall: landfall.replayDate, region: 'all', uplift: 100, delay: 2,
      evidence: `Synthetic cyclone demo. Day four has simulated gusts of ${landfall.gustKmh} km/h and rainfall of ${landfall.rainMm} mm. It replays on forecast day four.`,
      simulation: { weatherLandfall: landfall.date, weatherStart: days[0].date, weatherEnd: days.at(-1).date },
    },
  };
}

export function draftLandfall(text) {
  const dates = [...new Set(text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [])];
  return dates.length === 1 && isDate(dates[0]) ? dates[0] : '';
}

function isDate(value) {
  const day = dateNumber(value);
  return Number.isFinite(day) && new Date(day * DAY).toISOString().slice(0, 10) === value;
}

export function validateCyclone(event, dates) {
  if (!isDate(event.landfall)) return 'Enter a valid landfall date.';
  const offset = dateNumber(event.landfall);
  if (!dates.some((date) => String(dateNumber(date) - offset) in phases)) {
    return 'The cyclone phases must overlap the seven forecast dates.';
  }
  if (!['staff', 'weather', 'news', 'simulation'].includes(event.source)) return 'Choose a signal source.';
  if (event.source !== 'staff' && !event.evidence.trim()) return 'Paste the source excerpt for review.';
  if (!Number.isInteger(event.uplift) || event.uplift < 0 || event.uplift > 150
    || !Number.isInteger(event.delay) || event.delay < 0 || event.delay > 7) {
    return 'Use a peak uplift from 0 to 150% and a delivery delay from 0 to 7 days.';
  }
  return '';
}

export function essentialGroup(item) {
  const label = `${item.category} ${item.label}`.toLowerCase();
  if (/\bwater\b/.test(label)) return 'Water';
  if (/\bbatter(y|ies)\b/.test(label)) return 'Batteries';
  if (/\bcandles?\b/.test(label)) return 'Candles';
  if (/\b(packaged food|canned food|snackbar|readymeal)\b/.test(label)) return 'Packaged food';
  return '';
}

export function applyCyclone(item, policy, event, dates) {
  const group = essentialGroup(item);
  if (!event || (event.region !== 'all' && event.region !== item.region)) {
    return { forecast: item.forecast, policy, impact: null };
  }
  const landfall = dateNumber(event.landfall);
  const curve = dates.map((date) => {
    const phase = phases[dateNumber(date) - landfall];
    if (!phase) return { phase: 'Normal trading', multiplier: 1 };
    const [name, effect] = phase;
    const adjustment = effect < 0 ? effect : group ? effect * event.uplift / 100 : 0;
    return { phase: name, multiplier: 1 + adjustment };
  });
  const delayed = (day) => {
    const relative = dateNumber(dates[0]) + day - landfall;
    return relative >= -3 && relative <= 2 ? day + event.delay : day;
  };
  const lead = delayed(policy.lead);
  const arrival = policy.inbound ? delayed(policy.arrival) : policy.arrival;
  const review = lead < dates.length ? Math.min(policy.review, dates.length - lead) : policy.review;
  return {
    forecast: item.forecast.map((units, day) => units * curve[day].multiplier),
    policy: { ...policy, lead, arrival, review },
    impact: { group, curve, lead, arrival, review },
  };
}

export function assessCyclone(item, policy, residuals, event, dates) {
  const adjusted = applyCyclone(item, policy, event, dates);
  // The benchmark contains no cyclone labels. This is an explicit stress assumption.
  const uncertainty = adjusted.impact?.curve.map(({ phase }) => phase === 'Normal trading' ? 1 : 1.25);
  const stressed = uncertainty ? residuals.map((path) => path.map((error, day) =>
    error * uncertainty[day])) : residuals;
  const result = assess(item, adjusted.policy, stressed, adjusted.forecast);
  if (!adjusted.impact) return result;
  const normal = assess(item, policy, residuals);
  return {
    ...result,
    cyclone: {
      ...adjusted.impact,
      originalLead: policy.lead,
      originalReview: policy.review,
      baselineDaily: normal.daily,
      baselineQuantity: normal.quantity,
      baselineSafetyStock: normal.safetyStock,
      baselineRisk: normal.without,
    },
  };
}
