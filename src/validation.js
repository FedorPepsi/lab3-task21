const { ApiError, VALIDATION_MESSAGE } = require('./errors');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validator(src) {
  const s = src && typeof src === 'object' && !Array.isArray(src) ? src : {};
  const d = [];
  const absent = (f, required) => { if (required) d.push({ field: f, message: `Поле ${f} обязательно` }); };

  return {
    errors: d,
    err: (field, message) => d.push({ field, message }),

    string(f, { required = false, min = 1, max = 255 } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'string' || x.trim().length < min || x.trim().length > max) {
        d.push({ field: f, message: `Строка длиной от ${min} до ${max} символов` });
        return undefined;
      }
      return x.trim();
    },
    email(f, required = true) {
      const x = this.string(f, { required, max: 320 });
      if (x === undefined) return undefined;
      if (!EMAIL_RE.test(x)) { d.push({ field: f, message: 'Некорректный формат email' }); return undefined; }
      return x.toLowerCase();
    },
    password(f, { strong = true } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, true); return undefined; }
      if (typeof x !== 'string' || x.length < 8 || x.length > 128) {
        d.push({ field: f, message: 'Пароль: от 8 до 128 символов' });
        return undefined;
      }
      if (strong && !(/[A-Za-zА-Яа-яЁё]/.test(x) && /\d/.test(x))) {
        d.push({ field: f, message: 'Пароль должен содержать минимум одну букву и одну цифру' });
        return undefined;
      }
      return x;
    },
    int(f, { required = false, min = -Infinity, max = Infinity } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'number' || !Number.isInteger(x) || x < min || x > max) {
        d.push({ field: f, message: `Целое число${min > -Infinity ? ' от ' + min : ''}${max < Infinity ? ' до ' + max : ''}` });
        return undefined;
      }
      return x;
    },
    number(f, { required = false, gt = -Infinity } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'number' || !Number.isFinite(x) || x <= gt) {
        d.push({ field: f, message: `Число больше ${gt}` });
        return undefined;
      }
      return x;
    },
    uuid(f, { required = false } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'string' || !UUID_RE.test(x)) { d.push({ field: f, message: 'Ожидается UUID' }); return undefined; }
      return x.toLowerCase();
    },
    date(f, { required = false } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      const ok = typeof x === 'string' && DATE_RE.test(x) && !Number.isNaN(Date.parse(x)) &&
                 new Date(x).toISOString().slice(0, 10) === x;
      if (!ok) { d.push({ field: f, message: 'Ожидается дата в формате YYYY-MM-DD' }); return undefined; }
      return x;
    },
    datetime(f, { required = false } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'string' || Number.isNaN(Date.parse(x))) {
        d.push({ field: f, message: 'Ожидается дата и время в формате ISO 8601' });
        return undefined;
      }
      return x;
    },
    oneOf(f, values, { required = false } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (!values.includes(x)) { d.push({ field: f, message: `Допустимые значения: ${values.join(', ')}` }); return undefined; }
      return x;
    },
    bool(f, { required = false } = {}) {
      const x = s[f];
      if (x === undefined || x === null) { absent(f, required); return undefined; }
      if (typeof x !== 'boolean') { d.push({ field: f, message: 'Ожидается true или false' }); return undefined; }
      return x;
    },
    done() {
      if (d.length) throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, d);
    },
  };
}

// PATCH: хотя бы одно поле должно быть передано
function requireAny(fields) {
  if (Object.values(fields).every((x) => x === undefined)) {
    throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE,
      [{ field: 'body', message: 'Не передано ни одного поля для обновления' }]);
  }
}

function pagination(q) {
  const d = [];
  let page = 1;
  let limit = 20;
  if (q.page !== undefined) {
    if (!/^\d+$/.test(q.page) || Number(q.page) < 1) d.push({ field: 'page', message: 'page — целое число больше 0' });
    else page = Number(q.page);
  }
  if (q.limit !== undefined) {
    if (!/^\d+$/.test(q.limit) || Number(q.limit) < 1 || Number(q.limit) > 100) {
      d.push({ field: 'limit', message: 'limit — целое число от 1 до 100' });
    } else limit = Number(q.limit);
  }
  if (d.length) throw new ApiError(400, 'VALIDATION_ERROR', VALIDATION_MESSAGE, d);
  return { page, limit, offset: (page - 1) * limit };
}

const escapeLike = (s) => s.replace(/[\\%_]/g, '\\$&');

module.exports = { validator, requireAny, pagination, escapeLike };