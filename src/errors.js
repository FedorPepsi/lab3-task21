const VALIDATION_MESSAGE = 'Переданные данные не прошли проверку';

class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

module.exports = { ApiError, VALIDATION_MESSAGE };