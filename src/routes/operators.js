const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const { ApiError } = require('../errors');
const { validator, requireAny, pagination, escapeLike } = require('../validation');
const { wrap, buildUpdate } = require('../utils');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/forbidden');

const COLS = 'id, email, full_name, company_name, is_blocked, created_at';
const map = (r) => ({
  operatorId: r.id, email: r.email, fullName: r.full_name,
  companyName: r.company_name, isBlocked: r.is_blocked, createdAt: r.created_at,
});
const admin = [authenticate, requireRole('ADMIN')];

// 23. Список операторов
router.get('/', ...admin, wrap(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const v = validator(req.query);
  const search = v.string('search', { max: 200 });
  v.done();

  const params = [];
  let w = "WHERE role = 'OPERATOR'";
  if (search) {
    params.push(`%${escapeLike(search)}%`);
    w += ' AND (email ILIKE $1 OR company_name ILIKE $1 OR full_name ILIKE $1)';
  }
  const total = Number((await db.query(`SELECT count(*) FROM accounts ${w}`, params)).rows[0].count);
  const rows = (await db.query(
    `SELECT ${COLS} FROM accounts ${w} ORDER BY created_at DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset])).rows;
  res.json({ data: rows.map(map), meta: { total, page, limit } });
}));

// 24. Создание оператора
router.post('/', ...admin, wrap(async (req, res) => {
  const v = validator(req.body);
  const email = v.email('email');
  const password = v.password('password');
  const companyName = v.string('companyName', { required: true, max: 200 });
  const fullName = v.string('fullName', { max: 200 });
  v.done();

  const hash = await bcrypt.hash(password, 10);
  try {
    const r = await db.query(
      `INSERT INTO accounts (email, password_hash, full_name, company_name, role, email_confirmed)
       VALUES ($1, $2, $3, $4, 'OPERATOR', TRUE) RETURNING ${COLS}`,
      [email, hash, fullName || companyName, companyName]);
    res.status(201).json({ data: map(r.rows[0]) });
  } catch (e) {
    if (e.code === '23505') throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Учётная запись с таким email уже существует');
    throw e;
  }
}));

// 25. Редактирование / блокировка оператора
router.patch('/:id', ...admin, wrap(async (req, res) => {
  const p = validator(req.params);
  const id = p.uuid('id', { required: true });
  p.done();

  const v = validator(req.body);
  const f = {
    company_name: v.string('companyName', { max: 200 }),
    full_name: v.string('fullName', { max: 200 }),
    is_blocked: v.bool('isBlocked'),
  };
  v.done();
  requireAny(f);
  if (f.is_blocked === true) f.is_logged_in = false; // блокировка сразу завершает сессию

  const { sets, params } = buildUpdate(f);
  params.push(id);
  const r = await db.query(
    `UPDATE accounts SET ${sets.join(', ')} WHERE id = $${params.length} AND role = 'OPERATOR' RETURNING ${COLS}`, params);
  if (!r.rows[0]) throw new ApiError(404, 'OPERATOR_NOT_FOUND', 'Туроператор с указанным идентификатором не найден');
  res.json({ data: map(r.rows[0]) });
}));

module.exports = router;