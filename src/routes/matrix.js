const router = require('express').Router();
const { ApiError, VALIDATION_MESSAGE } = require('../errors');

const MAX_SIZE = 100;

function borderSum(matrix) {
  const n = matrix.length;
  let sum = 0;
  for (let j = 0; j < n; j++) {
    sum += matrix[0][j];
    if (n > 1) sum += matrix[n - 1][j];
  }
  for (let i = 1; i < n - 1; i++) {
    sum += matrix[i][0];
    sum += matrix[i][n - 1];
  }
  return sum;
}

const bad = (field, message) => {
  throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, [{ field, message }]);
};

router.post('/border-sum', (req, res) => {
  const matrix = req.body ? req.body.matrix : undefined;
  if (matrix === undefined) bad('matrix', 'Поле matrix обязательно');
  if (!Array.isArray(matrix)) bad('matrix', 'matrix должна быть массивом строк');
  const n = matrix.length;
  if (n === 0) bad('matrix', 'Матрица не должна быть пустой');
  if (n > MAX_SIZE) bad('matrix', `Размер матрицы не более ${MAX_SIZE}x${MAX_SIZE}`);

  const details = [];
  for (let i = 0; i < n; i++) {
    if (!Array.isArray(matrix[i])) { details.push({ field: `matrix[${i}]`, message: 'Строка матрицы должна быть массивом' }); continue; }
    if (matrix[i].length !== n) { details.push({ field: `matrix[${i}]`, message: `Матрица не квадратная: в строке ${matrix[i].length} элементов, ожидается ${n}` }); continue; }
    for (let j = 0; j < n; j++) {
      const x = matrix[i][j];
      if (typeof x !== 'number' || !Number.isFinite(x)) details.push({ field: `matrix[${i}][${j}]`, message: 'Элемент должен быть числом' });
    }
  }
  if (details.length) throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, details);

  res.status(200).json({ data: { size: n, sum: borderSum(matrix) } });
});

module.exports = router;