const router = require('express').Router();
const db = require('../db');
const { ApiError } = require('../errors');
const { validator, requireAny, pagination } = require('../validation');
const { wrap } = require('../utils');
const { authenticate } = require('../middleware/auth');
const requireRole = require('../middleware/forbidden');
const svc = require('../services/bookings');

const BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled'];
const VOUCHER = ['ready_to_start', 'hotel_booking', 'visa_processing', 'documents_assembling', 'documents_ready'];
const TRANSFER = ['ready_to_start', 'ticket_booking', 'registration', 'documents_assembling', 'documents_ready'];
const staff = [authenticate, requireRole('OPERATOR', 'ADMIN')];

function uuidParam(src, name) {
  const p = validator(src);
  const v = p.uuid(name, { required: true });
  p.done();
  return v;
}

// 17. Список броней
router.get('/bookings', ...staff, wrap(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const v = validator(req.query);
  const status = v.oneOf('status', BOOKING_STATUSES);
  const userId = v.uuid('user_id');
  const dateFrom = v.date('date_from');
  const dateTo = v.date('date_to');
  v.done();

  const where = [];
  const params = [];
  const add = (cond, val) => { params.push(val); where.push(cond.replace('?', '$' + params.length)); };
  if (status) add('status = ?', status);
  if (userId) add('user_id = ?', userId);
  if (dateFrom) add('check_in_date >= ?', dateFrom);
  if (dateTo) add('check_in_date <= ?', dateTo);
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = Number((await db.query(`SELECT count(*) FROM bookings ${w}`, params)).rows[0].count);
  const rows = (await db.query(
    `SELECT ${svc.COLS} FROM bookings ${w} ORDER BY contract_number LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset])).rows;
  res.json({ data: rows.map(svc.map), meta: { total, page, limit } });
}));

// 18. Просмотр брони (по id или по номеру договора). USER видит только свои.
router.get('/bookings/:id', authenticate, wrap(async (req, res) => {
  const v = validator(req.params);
  const id = v.string('id', { required: true, max: 50 });
  v.done();

  const r = await db.query(
    `SELECT ${svc.COLS} FROM bookings WHERE id::text = $1 OR contract_number = $1`, [id]);
  const b = r.rows[0];
  if (!b) throw new ApiError(404, 'BOOKING_NOT_FOUND', 'Бронирование с указанным идентификатором не найдено');
  if (req.user.role === 'USER' && b.user_id !== req.user.id) {
    throw new ApiError(403, 'FORBIDDEN', 'Нет прав доступа к данной броне');
  }
  res.json({ data: svc.map(b) });
}));

// 19. Создание брони
router.post('/bookings', ...staff, wrap(async (req, res) => {
  const v = validator(req.body);
  const data = {
    tourId: v.uuid('tourId', { required: true }),
    userId: v.uuid('userId', { required: true }),
    checkInDate: v.date('checkInDate', { required: true }),
    guestsCount: v.int('guestsCount', { required: true, min: 1, max: 10 }),
  };
  v.done();
  res.status(201).json({ data: await svc.create(data) });
}));

// 20. Редактирование брони (+ статусы)
router.patch('/bookings/:id', ...staff, wrap(async (req, res) => {
  const id = uuidParam(req.params, 'id');
  const v = validator(req.body);
  const f = {
    check_in_date: v.date('checkInDate'),
    guests_count: v.int('guestsCount', { min: 1, max: 10 }),
    status: v.oneOf('status', BOOKING_STATUSES),
    voucher_status: v.oneOf('voucherStatus', VOUCHER),
    transfer_status: v.oneOf('transferStatus', TRANSFER),
  };
  v.done();
  requireAny(f);
  res.json({ data: await svc.update(id, f) });
}));

// 21. Удаление брони
router.delete('/bookings/:id', ...staff, wrap(async (req, res) => {
  await svc.remove(uuidParam(req.params, 'id'));
  res.status(204).end();
}));

// 22. Редактирование брони конкретного пользователя
router.patch('/users/:userId/bookings/:id', ...staff, wrap(async (req, res) => {
  const p = validator(req.params);
  const userId = p.uuid('userId', { required: true });
  const id = p.uuid('id', { required: true });
  p.done();

  const v = validator(req.body);
  const f = {
    status: v.oneOf('status', ['confirmed', 'cancelled']),
    voucher_status: v.oneOf('voucherStatus', VOUCHER),
    transfer_status: v.oneOf('transferStatus', TRANSFER),
  };
  v.done();
  requireAny(f);
  res.json({ data: await svc.update(id, f, userId) });
}));

module.exports = router;