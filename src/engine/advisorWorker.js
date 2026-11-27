import { assess, compareWindows, defaultPolicy, residualFor } from './advisor.js';

import { assessCyclone, validateCyclone } from './cyclone.js';
import { explainHoliday } from './advisorTrees.js';

let bundle;
let lookup;
let replayRows;
let dataUrl;
let trees;

self.onmessage = async ({ data }) => {
  const { id, action } = data;
  try {
    if (action === 'load') {
      dataUrl = data.url;
      const response = await fetch(new URL('advisor.json', dataUrl));
      if (!response.ok) throw new Error('Forecast data could not be loaded.');
      bundle = await response.json();
      lookup = new Map(bundle.products.map((item) => [item.id, item]));
      const products = bundle.products.map((item) => ({
        ...item, risk: assess(item, { ...defaultPolicy, lead: item.lead }, residualFor(bundle, item)),
      }));
      const { residuals, ...publicBundle } = bundle;
      self.postMessage({ id, result: { ...publicBundle, products } });
    } else if (action === 'scenario' || action === 'cyclone') {
      if (data.event) {
        const issue = validateCyclone(data.event, bundle.dates);
        if (issue) throw new Error(issue);
      }
      const calculate = (item, policy) =>
        assessCyclone(item, policy, residualFor(bundle, item), data.event, bundle.dates);
      const result = action === 'scenario'
        ? calculate(lookup.get(data.product), data.policy)
        : bundle.products.map((item) => ({
          ...item, risk: calculate(item, { ...defaultPolicy, lead: item.lead }),
        }));
      self.postMessage({ id, result });
    } else if (action === 'calendar') {
      if (!trees) {
        trees = fetch(new URL('advisor-trees.json', dataUrl)).then(async (response) => {
          if (!response.ok) throw new Error('Calendar contributions are unavailable.');
          const model = await response.json();
          if (model.version !== bundle.version) throw new Error('Model and forecast versions differ.');
          return model;
        }).catch((error) => { trees = null; throw error; });
      }
      const item = lookup.get(data.product);
      const model = await trees;
      self.postMessage({ id, result: item.forecast.map((_, day) => explainHoliday(model, item.id, day)) });
    } else if (action === 'replay') {
      if (!replayRows) {
        const response = await fetch(new URL('advisor-replay.json', dataUrl));
        if (!response.ok) throw new Error('Replay data could not be loaded.');
        replayRows = await response.json();
      }
      const origins = new Set(bundle.weeks.slice(-data.weeks));
      const rows = replayRows.filter((row) => origins.has(row.origin)
        && (!data.product || row.id === data.product));
      self.postMessage({ id, result: compareWindows(rows, lookup, (item) => residualFor(bundle, item)) });
    }
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
