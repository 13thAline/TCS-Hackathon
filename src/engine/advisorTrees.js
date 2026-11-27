function scoreTree(node, features) {
  while (Array.isArray(node)) {
    const [index, threshold, missingGoesLeft, yes, no] = node;
    const value = features[index];
    const goesLeft = value == null ? missingGoesLeft : Math.fround(value) < Math.fround(threshold);
    node = goesLeft ? yes : no;
  }
  return node;
}

export function predictTrees(model, features) {
  let score = Math.fround(model.base);
  for (const tree of model.trees) score = Math.fround(score + Math.fround(scoreTree(tree, features)));
  return Math.max(0, score);
}

export function explainHoliday(model, id, horizon) {
  const row = model.vectors[id][horizon];
  if (row[model.holidayIndex] !== 1) return null;
  const actual = predictTrees(model, row);
  const scenario = row.slice();
  scenario[model.holidayIndex] = 0;
  const ordinary = predictTrees(model, scenario);
  return { units: actual - ordinary, fraction: ordinary > 0 ? (actual - ordinary) / ordinary : null };
}
