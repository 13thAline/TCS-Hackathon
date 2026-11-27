import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultPolicy } from '../src/engine/advisor.js';
import { applyCyclone, assessCyclone, draftLandfall, simulatedCyclone, validateCyclone } from '../src/engine/cyclone.js';

const dates = Array.from({ length: 7 }, (_, i) => `2025-01-0${i + 1}`);
const item = { category: 'Water', label: 'Water 1L', region: 'North', forecast: Array(7).fill(10), stock: 20, age: 0, validationRows: 30 };
const policy = { ...defaultPolicy, lead: 2, review: 4, inbound: 5, arrival: 1 };
const event = { landfall: '2025-01-04', source: 'weather', evidence: 'Landfall on 2025-01-04', region: 'North', uplift: 100, delay: 2 };
const paths = Array.from({ length: 12 }, () => Array(7).fill(0));

test('extracts only a unique ISO date and rejects events outside coverage', () => {
  assert.equal(draftLandfall(event.evidence), '2025-01-04');
  assert.equal(draftLandfall('Issued 2025-01-02. Landfall 2025-01-04.'), '');
  assert.equal(draftLandfall('2025-02-30'), '');
  assert.equal(validateCyclone(event, dates), '');
  assert.match(validateCyclone({ ...event, landfall: '2025-02-01' }, dates), /overlap/);
  assert.match(validateCyclone({ ...event, evidence: '' }, dates), /excerpt/);
});

test('applies preparation, shutdown and recovery only to the confirmed scope', () => {
  const adjusted = applyCyclone(item, policy, event, dates);
  assert.deepEqual(adjusted.forecast, [13.5, 18, 20, 4, 7, 14.5, 12]);
  assert.equal(adjusted.policy.lead, 4);
  assert.equal(adjusted.policy.arrival, 3);
  assert.equal(adjusted.policy.review, 3);
  assert.deepEqual(applyCyclone({ ...item, region: 'South' }, policy, event, dates).forecast, item.forecast);
  assert.deepEqual(applyCyclone({ ...item, label: 'Yogurt', category: 'Yogurt' }, policy, event, dates).forecast, [10, 10, 10, 4, 7, 10, 10]);
  assert.equal(applyCyclone(item, policy, null, dates).impact, null);
});

test('alerts before the delayed delivery and avoids unsupported order quantities', () => {
  const result = assessCyclone(item, policy, paths, event, dates);
  assert.equal(result.shortageDay, 1);
  assert.equal(result.before, 1);
  assert.ok(result.quantity > result.cyclone.baselineQuantity);
  const beyond = assessCyclone(item, policy, paths, { ...event, delay: 7 }, dates);
  assert.equal(beyond.quantity, null);
  assert.equal(beyond.before, 1);
});

test('synthetic weather spans the next seven calendar days and drives the replay', () => {
  const simulation = simulatedCyclone(dates, new Date(2026, 11, 29, 15));
  assert.equal(simulation.days[0].date, '2026-12-30');
  assert.equal(simulation.days[6].date, '2027-01-05');
  assert.equal(simulation.event.simulation.weatherLandfall, '2027-01-02');
  assert.equal(simulation.event.landfall, dates[3]);
  assert.equal(validateCyclone(simulation.event, dates), '');
  const result = assessCyclone(item, policy, paths, simulation.event, dates);
  assert.equal(result.daily[2], 20);
  assert.equal(result.daily[3], 4);
  assert.equal(result.before, 1);
});
