const router = require('express').Router();
const db = require('../db');
const { ApiError } = require('../errors');
const { validator, requireAny, pagination, escapeLike } = require('../validation');
const { wrap, buildUpdate } = require('../utils');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/forbidden');

const STATUSES = ['active', 'on_sale', 'booked', 'ready_for_sale', 'paused', 'completed']
  .map((name, i) => ({ statusId: `00000000-0000-4000-8000-00000000000${i + 1}`, name }));
const NAMES = STATUSES.map((s) => s.name);

const COLS = `id, title, price, hotel_id, status, total_seats, booked_seats,
  to_char(planned_start_date, 'YYYY-MM-DD') AS planned_start_date,
  to_char(planned_end_date, 'YYYY-MM-DD') AS planned_end_date,
  actual_departure_at, actual_arrival_at, created_at`;

const map = (r) => ({
  tourId: r.id,
  title: r.title,
  price: Number(r.price),
  hotelId: r.hotel_id,
  status: r.status,
  totalSeats: r.total_seats,
  bookedSeats: r.booked_seats,
  // процент заполненности — только для статуса «в продаже»
  fillPercent: r.status === 'on_sale' ? Math.round((r.booked_seats / r.total_seats) * 1000) / 10 : null,
  plannedStartDate: r.planned_start_date,
  plannedEndDate: r.planned_end_date,
  // реальные даты — только для статуса «завершён»
  actualDepartureAt: r.status === 'completed' ? r.actual_departure_at : null,
  actualArrivalAt: r.status === 'completed' ? r.actual_arrival_at : null,
  createdAt: r.created_at,
});

const tourNotFound = () => new ApiError(404, 'TOUR_NOT_FOUND', 'Тур с указанным идентификатором не найден');

async function assertHotel(hotelId) {
  const r = await db.query('SELECT 1 FROM hotels WHERE id = $1', [hotelId]);
  if (!r.rowCount) throw new ApiError(404, 'HOTEL_NOT_FOUND', 'Отель с указанным идентификатором не найден');
}

function idParam(req) {
  const p = validator(req.params);
  const id = p.uuid('id', { required: true });
  p.done();
  return id;
}

// 7. Статусы туров (публично)
router.get('/statuses', (req, res) => res.json({ data: STATUSES }));

// 8. Список туров (публично)
router.get('/', wrap(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const v = validator(req.query);
  const search = v.string('search', { max: 200 });
  const status = v.oneOf('status', NAMES);
  v.done();

  const where = [];
  const params = [];
  if (search) { params.push(`%${escapeLike(search)}%`); where.push(`title ILIKE $${params.length}`); }
  if (status) { params.push(status); where.push(`status = $${params.length}`); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = Number((await db.query(`SELECT count(*) FROM tours ${w}`, params)).rows[0].count);
  const rows = (await db.query(
    `SELECT ${COLS} FROM tours ${w} ORDER BY created_at DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset])).rows;
  res.json({ data: rows.map(map), meta: { total, page, limit } });
}));

// 9. Создание тура (ADMIN)
router.post('/', authenticate, requireRole('ADMIN'), wrap(async (req, res) => {
  const v = validator(req.body);
  const title = v.string('title', { required: true, max: 200 });
  const price = v.number('price', { required: true, gt: 0 });
  const hotelId = v.uuid('hotelId', { required: true });
  const totalSeats = v.int('totalSeats', { min: 1, max: 32767 });
  const status = v.oneOf('status', NAMES);
  const start = v.date('plannedStartDate');
  const end = v.date('plannedEndDate');
  v.done();

  const startDate = start || new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const endDate = end || new Date(Date.parse(startDate) + 7 * 864e5).toISOString().slice(0, 10);
  await assertHotel(hotelId);

  const r = await db.query(
    `INSERT INTO tours (title, price, hotel_id, status, total_seats, planned_start_date, planned_end_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLS}`,
    [title, price, hotelId, status || 'active', totalSeats || 20, startDate, endDate]);
  res.status(201).json({ data: map(r.rows[0]) });
}));

// 10. Редактирование тура, в т.ч. статуса (OPERATOR, ADMIN)
router.patch('/:id', authenticate, requireRole('OPERATOR', 'ADMIN'), wrap(async (req, res) => {
  const id = idParam(req);
  const v = validator(req.body);
  const f = {
    title: v.string('title', { max: 200 }),
    price: v.number('price', { gt: 0 }),
    hotel_id: v.uuid('hotelId'),
    total_seats: v.int('totalSeats', { min: 1, max: 32767 }),
    planned_start_date: v.date('plannedStartDate'),
    planned_end_date: v.date('plannedEndDate'),
    status: v.oneOf('status', NAMES),
    actual_departure_at: v.datetime('actualDepartureAt'),
    actual_arrival_at: v.datetime('actualArrivalAt'),
  };
  v.done();
  requireAny(f);
  if (f.hotel_id) await assertHotel(f.hotel_id);

  const { sets, params } = buildUpdate(f);
  params.push(id);
  const r = await db.query(`UPDATE tours SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLS}`, params);
  if (!r.rows[0]) throw tourNotFound();
  res.json({ data: map(r.rows[0]) });
}));

// 11. Удаление тура (ADMIN)
router.delete('/:id', authenticate, requireRole('ADMIN'), wrap(async (req, res) => {
  const r = await db.query('DELETE FROM tours WHERE id = $1 RETURNING id', [idParam(req)]);
  if (!r.rows[0]) throw tourNotFound();
  res.status(204).end();
}));

// 12. Изменение статуса тура (OPERATOR)
router.put('/:id/status', authenticate, requireRole('OPERATOR'), wrap(async (req, res) => {
  const id = idParam(req);
  const v = validator(req.body);
  const statusId = v.oneOf('statusId', STATUSES.map((s) => s.statusId), { required: true });
  v.done();

  const name = STATUSES.find((s) => s.statusId === statusId).name;
  const r = await db.query('UPDATE tours SET status = $1 WHERE id = $2 RETURNING id', [name, id]);
  if (!r.rows[0]) throw tourNotFound();
  res.json({ data: { tourId: id, statusId, status: name } });
}));

module.exports = router;