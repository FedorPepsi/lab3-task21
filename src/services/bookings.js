const { withTx } = require('../db');
const { ApiError } = require('../errors');
const { buildUpdate } = require('../utils');

const COLS = `id, contract_number, user_id, tour_id, to_char(check_in_date, 'YYYY-MM-DD') AS check_in_date,
  guests_count, status, voucher_status, transfer_status`;

const map = (r) => ({
  bookingId: r.id, contractNumber: r.contract_number, userId: r.user_id, tourId: r.tour_id,
  checkInDate: r.check_in_date, guestsCount: r.guests_count, status: r.status,
  voucherStatus: r.voucher_status, transferStatus: r.transfer_status,
});

// отменённая бронь места не занимает
const held = (status, guests) => (status === 'cancelled' ? 0 : guests);

async function shiftSeats(c, tourId, delta) {
  if (delta === 0) return;
  const t = (await c.query('SELECT total_seats, booked_seats FROM tours WHERE id = $1 FOR UPDATE', [tourId])).rows[0];
  if (!t) throw new ApiError(404, 'TOUR_NOT_FOUND', 'Тур с указанным идентификатором не найден');
  if (delta > 0 && t.total_seats - t.booked_seats < delta) {
    throw new ApiError(409, 'NO_AVAILABLE_SEATS', 'На выбранные даты отсутствуют свободные места по туру');
  }
  await c.query('UPDATE tours SET booked_seats = GREATEST(booked_seats + $1, 0) WHERE id = $2', [delta, tourId]);
}

function notFound(userScoped) {
  return userScoped
    ? new ApiError(404, 'NOT_FOUND', 'Пользователь или бронь не найдены')
    : new ApiError(404, 'BOOKING_NOT_FOUND', 'Бронирование с указанным идентификатором не найдено');
}

exports.map = map;
exports.COLS = COLS;

exports.create = ({ tourId, userId, checkInDate, guestsCount }) => withTx(async (c) => {
  const u = await c.query("SELECT 1 FROM accounts WHERE id = $1 AND role = 'USER'", [userId]);
  if (!u.rowCount) throw new ApiError(404, 'USER_NOT_FOUND', 'Учётная запись пользователя не найдена');
  await shiftSeats(c, tourId, guestsCount);
  const r = await c.query(
    `INSERT INTO bookings (contract_number, user_id, tour_id, check_in_date, guests_count)
     VALUES ('DOG-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('booking_contract_seq')::text, 3, '0'), $1, $2, $3, $4)
     RETURNING ${COLS}`,
    [userId, tourId, checkInDate, guestsCount]);
  return map(r.rows[0]);
});

// fields — { колонка: значение }; userId задан для маршрута /users/{userId}/bookings/{id}
exports.update = (id, fields, userId) => withTx(async (c) => {
  const cur = (await c.query(`SELECT ${COLS} FROM bookings WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!cur || (userId && cur.user_id !== userId)) throw notFound(Boolean(userId));

  const guests = fields.guests_count ?? cur.guests_count;
  const status = fields.status ?? cur.status;
  await shiftSeats(c, cur.tour_id, held(status, guests) - held(cur.status, cur.guests_count));

  const { sets, params } = buildUpdate(fields);
  params.push(id);
  const r = await c.query(`UPDATE bookings SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${COLS}`, params);
  return map(r.rows[0]);
});

exports.remove = (id) => withTx(async (c) => {
  const cur = (await c.query(`SELECT ${COLS} FROM bookings WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!cur) throw notFound(false);
  await shiftSeats(c, cur.tour_id, -held(cur.status, cur.guests_count));
  await c.query('DELETE FROM bookings WHERE id = $1', [id]);
});