const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// { column: value } -> { sets: ['column = $1'], params: [value] } (undefined пропускается)
function buildUpdate(fields) {
  const sets = [];
  const params = [];
  for (const [col, val] of Object.entries(fields)) {
    if (val !== undefined) {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    }
  }
  return { sets, params };
}

module.exports = { wrap, buildUpdate };