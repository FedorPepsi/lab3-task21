const router = require('express').Router();
const db = require('../db');
const { ApiError } = require('../errors');
const { validator, requireAny, pagination, escapeLike } = require('../validation');
const { wrap, buildUpdate } = require('../utils');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/forbidden');

const COLS = 'id, name, address, stars, status, created_at';
const map = (r) => ({ hotelId: r.id, name: r.name, address: r.address, stars: r.stars, status: r.status, createdAt: r.created_at });
const notFound = () => new ApiError(404, 'HOTEL_NOT_FOUND', 'Отель с указанным идентификатором не найден');
const staff = [authenticate, requireRole('OPERATOR', 'ADMIN')];

function idParam(req) {
  const p = validator(req.params);
  const id = p.uuid('id', { required: true });
  p.done();
  return id;
}

// 13. Список отелей
router.get('/', ...staff, wrap(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const v = validator(req.query);
  const city = v.string('city', { max: 200 });
  v.done();

  const params = [];
  let w = '';
  if (city) { params.push(`%${escapeLike(city)}%`); w = 'WHERE address ILIKE $1'; }
  const total = Number((await db.query(`SELECT count(*) FROM hotels ${w}`, params)).rows[0].count);
  const rows = (await db.query(
    `SELECT ${COLS} FROM hotels ${w} ORDER BY created_at DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset])).rows;
  res.json({ data: rows.map(map), meta: { total, page, limit } });
}));

// 14. Создание отеля
router.post('/', ...staff, wrap(async (req, res) => {
  const v = validator(req.body);
  const name = v.string('name', { required: true, max: 150 });
  const address = v.string('address', { required: true, max: 300 });
  const stars = v.int('stars', { required: true, min: 1, max: 5 });
  const status = v.oneOf('status', ['active', 'inactive']);
  v.done();

  const r = await db.query(
    `INSERT INTO hotels (name, address, stars, status) VALUES ($1, $2, $3, $4) RETURNING ${COLS}`,
    [name, address, stars, status || 'active']);
  res.status(201).json({ data: map(r.rows[0]) });
}));

// 15. Редактирование отеля
router.patch('/:id', ...staff, wrap(async (req, res) => {
  const id = idParam(req);
  const v = validator(req.body);
  const f = {
    name: v.string('name', { max: 150 }),
    address: v.string('address', { max: 300 }),
    stars: v.int('stars', { min: 1, max: 5 }),
    status: v.oneOf('status', ['active', 'inactive']),
  };
  v.done();
  requireAny(f);

  const { sets, params } = buildUpdate(f);
  params.push(id);
  const r = await db.query(`UPDATE hotels SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLS}`, params);
  if (!r.rows[0]) throw notFound();
  res.json({ data: map(r.rows[0]) });
}));

// 16. Удаление отеля
router.delete('/:id', ...staff, wrap(async (req, res) => {
  const r = await db.query('DELETE FROM hotels WHERE id = $1 RETURNING id', [idParam(req)]);
  if (!r.rows[0]) throw notFound();
  res.status(204).end();
}));

module.exports = router;