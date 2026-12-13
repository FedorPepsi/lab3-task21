const { ApiError } = require('../errors');

const send = (res, status, code, message, details = []) =>
  res.status(status).json({ error: { code, message, details } });

exports.notFound = (req, res) => send(res, 404, 'NOT_FOUND', 'Запрашиваемый ресурс не найден');

// eslint-disable-next-line no-unused-vars
exports.errorHandler = (err, req, res, next) => {
  if (err instanceof ApiError) return send(res, err.status, err.code, err.message, err.details);
  if (err.type === 'entity.parse.failed') {
    return send(res, 400, 'VALIDATION_ERROR', 'Тело запроса не является корректным JSON',
      [{ field: 'body', message: 'Некорректный JSON' }]);
  }
  if (err.code === '23514') return send(res, 400, 'VALIDATION_ERROR', 'Данные нарушают ограничения базы данных');
  if (err.code === '23503') return send(res, 409, 'RELATED_ENTITIES_EXIST', 'Операция невозможна из-за связанных записей');
  if (err.code === '23505') return send(res, 409, 'CONFLICT', 'Запись с такими данными уже существует');
  console.error(err);
  return send(res, 500, 'INTERNAL_SERVER_ERROR', 'Внутренняя ошибка сервера');
};