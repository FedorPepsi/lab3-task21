const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const { ApiError } = require('../errors');
const { wrap } = require('../utils');

const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', 'Токен авторизации отсутствует, истёк или недействителен');

exports.authenticate = wrap(async (req, res, next) => {
  const m = (req.headers.authorization || '').match(/^Bearer (.+)$/i);
  if (!m) throw unauthorized();

  let payload;
  try { payload = jwt.verify(m[1], cfg.jwtSecret); } catch { throw unauthorized(); }
  if (payload.type !== 'access') throw unauthorized();

  const { rows } = await db.query(
    'SELECT id, email, full_name, company_name, role, is_logged_in, is_blocked FROM accounts WHERE id = $1',
    [payload.sub]
  );
  const acc = rows[0];
  if (!acc || !acc.is_logged_in || acc.is_blocked) throw unauthorized(); // после logout токен недействителен

  req.user = acc;
  next();
});