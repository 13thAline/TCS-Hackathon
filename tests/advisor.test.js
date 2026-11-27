import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assess, compareWindows, defaultPolicy, residualFor } from '../src/engine/advisor.js';
import { predictTrees } from '../src/engine/advisorTrees.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url)));
const bundle = load('advisor');
const rows = load('advisor-replay');
const trees = load('advisor-trees');

test('browser tree evaluator matches the Python export for all series and horizons', () => {
  const predictions = readFileSync(new URL('../xgboost_results/future_forecast.csv', import.meta.url), 'utf8');
  const [, ...lines] = predictions.trim().split(/\r?\n/);
  assert.equal(lines.length, 1890);
  for (const line of lines) {
    const [sku, region, channel, , , , horizon, , , , expected] = line.split(',');
    const values = trees.vectors[[sku, region, channel].join('|')][Number(horizon) - 1];
    const result = predictTrees(trees, values);
    assert.ok(Math.abs(result - Number(expected)) < 0.0002, `${sku} horizon ${horizon}: ${result} vs ${expected}`);
  }
});

test('stockout before delivery persists after a later order and orders obey caps', () => {
  const product = { stock: 3, age: 0, validationRows: 50, forecast: Array(7).fill(10) };
  const sample = Array.from({ length: 20 }, () => Array(7).fill(0));
  const input = { ...defaultPolicy, lead: 2, review: 2, shelf: 2, pack: 6, max: 16 };
  const result = assess(product, input, sample);
  assert.equal(result.before, 1);
  assert.equal(result.withOrder, 1);
  assert.equal(result.quantity, 12);
  assert.equal(result.hardCap, 12);
  assert.equal(assess({ ...product, age: 1 }, input, sample).quantity, null);
  assert.equal(assess(product, { ...input, lead: 6 }, sample).quantity, null);
});

test('all 270 series have seven forecasts, and replay is deterministic', () => {
  assert.equal(bundle.products.length, 270);
  const lookup = new Map(bundle.products.map((item) => [item.id, item]));
  assert.equal(lookup.size, 270);
  assert.ok(bundle.products.every((item) => item.forecast.length === 7));
  const run = () => compareWindows(rows, lookup, (item) => residualFor(bundle, item));
  const result = run();
  assert.ok(result.windows > 500);
  assert.ok(result.windows <= rows.length);
  assert.deepEqual(result, run());
});
