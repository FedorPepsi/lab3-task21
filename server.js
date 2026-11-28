const express = require('express');

const app = express();
const PORT = 3000;
const MAX_SIZE = 100;

app.use(express.json());
app.use(express.static('public'));

function fail(res, status, code, message, details) {
  res.status(status).json({ error: { code, message, details } });
}

function borderSum(matrix) {
  const n = matrix.length;
  let sum = 0;

  for (let j = 0; j < n; j++) {
    sum += matrix[0][j];
    if (n > 1) {
      sum += matrix[n - 1][j];
    }
  }

  for (let i = 1; i < n - 1; i++) {
    sum += matrix[i][0];
    sum += matrix[i][n - 1];
  }

  return sum;
}

app.post('/api/v1/matrix/border-sum', (req, res) => {
  const matrix = req.body ? req.body.matrix : undefined;
  const details = [];

  if (matrix === undefined) {
    details.push({ field: 'matrix', message: 'Поле matrix обязательно' });
    return fail(res, 400, 'VALIDATION_ERROR', 'Переданные данные не прошли проверку', details);
  }

  if (!Array.isArray(matrix)) {
    details.push({ field: 'matrix', message: 'matrix должна быть массивом строк' });
    return fail(res, 400, 'VALIDATION_ERROR', 'Переданные данные не прошли проверку', details);
  }

  const n = matrix.length;

  if (n === 0) {
    details.push({ field: 'matrix', message: 'Матрица не должна быть пустой' });
    return fail(res, 400, 'VALIDATION_ERROR', 'Переданные данные не прошли проверку', details);
  }

  if (n > MAX_SIZE) {
    details.push({ field: 'matrix', message: 'Размер матрицы не более ' + MAX_SIZE + 'x' + MAX_SIZE });
    return fail(res, 400, 'VALIDATION_ERROR', 'Переданные данные не прошли проверку', details);
  }

  for (let i = 0; i < n; i++) {
    if (!Array.isArray(matrix[i])) {
      details.push({ field: 'matrix[' + i + ']', message: 'Строка матрицы должна быть массивом' });
      continue;
    }
    if (matrix[i].length !== n) {
      details.push({ field: 'matrix[' + i + ']', message: 'Матрица не квадратная: в строке ' + matrix[i].length + ' элементов, ожидается ' + n });
      continue;
    }
    for (let j = 0; j < n; j++) {
      const value = matrix[i][j];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        details.push({ field: 'matrix[' + i + '][' + j + ']', message: 'Элемент должен быть числом' });
      }
    }
  }

  if (details.length > 0) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Переданные данные не прошли проверку', details);
  }

  const sum = borderSum(matrix);

  console.log('Матрица ' + n + 'x' + n + ', сумма крайних элементов: ' + sum);

  res.status(200).json({ data: { size: n, sum } });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return fail(res, 400, 'VALIDATION_ERROR', 'Тело запроса не является корректным JSON', [{ field: 'body', message: 'Некорректный JSON' }]);
  }
  return fail(res, 500, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера', []);
});

app.listen(PORT, () => {
  console.log('Сервер запущен: http://localhost:' + PORT);
});