const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const mail = require('../mailer');
const { ApiError } = require('../errors');
const { validator } = require('../validation');
const { wrap } = require('../utils');
const { authenticate } = require('../middleware/auth');

const sign = (payload, expiresIn) => jwt.sign(payload, cfg.jwtSecret, { expiresIn });

function verifyToken(token, type) {
  try {
    const p = jwt.verify(token, cfg.jwtSecret);
    if (p.type !== type) throw new Error('wrong type');
    return p;
  } catch {
    throw new ApiError(400, 'INVALID_TOKEN', 'Токен недействителен или срок его действия истёк');
  }
}

// 1. Регистрация
router.post('/register', wrap(async (req, res) => {
  const v = validator(req.body);
  const email = v.email('email');
  const password = v.password('password');
  const fullName = v.string('fullName', { required: true, max: 200 });
  v.done();

  const hash = await bcrypt.hash(password, 10);
  let acc;
  try {
    const r = await db.query(
      "INSERT INTO accounts (email, password_hash, full_name, role) VALUES ($1, $2, $3, 'USER') RETURNING id, email",
      [email, hash, fullName]
    );
    acc = r.rows[0];
  } catch (e) {
    if (e.code === '23505') throw new ApiError(409, 'EMAIL_ALREADY_EXISTS', 'Учётная запись с таким email уже существует');
    throw e;
  }
  mail.send(acc.email, 'Подтверждение email', 'Токен подтверждения: ' + sign({ sub: acc.id, type: 'confirm' }, '24h'));
  res.status(201).json({ data: { accountId: acc.id, email: acc.email } });
}));

// 2. Вход
router.post('/login', wrap(async (req, res) => {
  const v = validator(req.body);
  const email = v.email('email');
  const password = v.password('password', { strong: false });
  v.done();

  const { rows } = await db.query(
    'SELECT id, password_hash, role, email_confirmed, is_blocked FROM accounts WHERE email = $1', [email]);
  const acc = rows[0];
  if (!acc || !(await bcrypt.compare(password, acc.password_hash))) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль');
  }
  if (acc.is_blocked) throw new ApiError(403, 'ACCOUNT_BLOCKED', 'Учётная запись заблокирована');
  if (!acc.email_confirmed) throw new ApiError(403, 'EMAIL_NOT_CONFIRMED', 'Email не подтверждён');

  await db.query('UPDATE accounts SET is_logged_in = TRUE WHERE id = $1', [acc.id]);
  res.json({
    data: {
      accessToken: sign({ sub: acc.id, role: acc.role, type: 'access' }, '1h'),
      refreshToken: sign({ sub: acc.id, type: 'refresh' }, '7d'),
      accountId: acc.id,
      role: acc.role,
    },
  });
}));

// 3. Подтверждение email (по token из письма или по email, как на диаграмме)
router.post('/confirm-email', wrap(async (req, res) => {
  const v = validator(req.body);
  const token = v.string('token', { max: 2000 });
  const email = v.email('email', false);
  if (token === undefined && email === undefined && v.errors.length === 0) v.err('token', 'Передайте token (или email)');
  v.done();

  const r = token !== undefined
    ? await db.query('SELECT id, email_confirmed FROM accounts WHERE id = $1', [verifyToken(token, 'confirm').sub])
    : await db.query('SELECT id, email_confirmed FROM accounts WHERE email = $1', [email]);
  const acc = r.rows[0];
  if (!acc) throw new ApiError(404, 'USER_NOT_FOUND', 'Учётная запись не найдена');
  if (acc.email_confirmed) throw new ApiError(409, 'EMAIL_ALREADY_CONFIRMED', 'Email уже подтверждён');

  await db.query('UPDATE accounts SET email_confirmed = TRUE WHERE id = $1', [acc.id]);
  res.json({ message: 'Email успешно подтвержден' });
}));

// 4. Восстановление пароля, шаг 1: отправка токена (ответ одинаковый, чтобы не раскрывать наличие учётки)
router.post('/recovery', wrap(async (req, res) => {
  const v = validator(req.body);
  const email = v.email('email');
  v.done();

  const { rows } = await db.query('SELECT id, email_confirmed FROM accounts WHERE email = $1', [email]);
  if (rows[0] && rows[0].email_confirmed) {
    mail.send(email, 'Восстановление пароля', 'Токен сброса: ' + sign({ sub: rows[0].id, type: 'reset' }, '1h'));
  }
  res.json({ message: 'Инструкция по восстановлению отправлена на email' });
}));

// 4.1 Восстановление пароля, шаг 2: установка нового пароля
router.post('/recovery/confirm', wrap(async (req, res) => {
  const v = validator(req.body);
  const token = v.string('token', { required: true, max: 2000 });
  const newPassword = v.password('newPassword');
  v.done();

  const p = verifyToken(token, 'reset');
  const hash = await bcrypt.hash(newPassword, 10);
  const r = await db.query(
    'UPDATE accounts SET password_hash = $1, is_logged_in = FALSE WHERE id = $2 AND email_confirmed = TRUE RETURNING id',
    [hash, p.sub]);
  if (!r.rows[0]) throw new ApiError(404, 'USER_NOT_FOUND', 'Учётная запись не найдена');
  res.json({ message: 'Пароль успешно изменён' });
}));

// 6. Выход
router.post('/logout', authenticate, wrap(async (req, res) => {
  await db.query('UPDATE accounts SET is_logged_in = FALSE WHERE id = $1', [req.user.id]);
  res.status(204).end();
}));

module.exports = router;