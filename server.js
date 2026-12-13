const fs = require('fs');
const path = require('path');
const db = require('./src/db');
const initDb = require('./src/initDb');
const express = require('express');
const yaml = require('js-yaml');
const swaggerUi = require('swagger-ui-express');

const cfg = require('./src/config');
const rateLimit = require('./src/middleware/rateLimit');
const { notFound, errorHandler } = require('./src/middleware/error');

const app = express();
// за прокси хостинга req.ip должен быть реальным IP клиента (иначе 429 считает всех вместе)
app.set('trust proxy', Number(process.env.TRUST_PROXY) || false);
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

// Swagger UI и сам файл спецификации
const openapi = yaml.load(fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.get('/openapi.yaml', (req, res) => res.sendFile(path.join(__dirname, 'openapi.yaml')));

app.get('/health', async (req, res) => {
  try { await db.query('SELECT 1'); res.json({ status: 'ok' }); }
  catch { res.status(503).json({ status: 'db_unavailable' }); }
});
const api = express.Router();
// Middleware №2: 429 TOO MANY REQUESTS (общий лимит + более строгий для /auth)
api.use(rateLimit({ windowMs: cfg.rate.windowMs, max: cfg.rate.max }));
api.use('/auth', rateLimit({ windowMs: cfg.rate.windowMs, max: cfg.rate.authMax }), require('./src/routes/auth'));
api.use('/matrix', require('./src/routes/matrix'));          // лаба 3
api.use('/account', require('./src/routes/account'));
api.use('/tours', require('./src/routes/tours'));
api.use('/hotels', require('./src/routes/hotels'));
api.use('/operators', require('./src/routes/operators'));
api.use(require('./src/routes/bookings'));                   // /bookings и /users/:userId/bookings/:id
app.use('/api/v1', api);

app.use(notFound);
app.use(errorHandler);

async function start() {
  if (cfg.autoInitDb) await initDb();
  const server = app.listen(cfg.port, () => {
    console.log('Сервер запущен: http://localhost:' + cfg.port);
    console.log('Swagger UI:     http://localhost:' + cfg.port + '/docs');
  });
  const shutdown = (sig) => {
    console.log(sig + ': остановка сервера');
    server.close(async () => { await db.pool.end().catch(() => {}); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
start().catch((e) => { console.error('Не удалось запустить сервер:', e); process.exit(1); });