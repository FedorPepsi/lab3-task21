const fs = require('fs');
const path = require('path');
const express = require('express');
const yaml = require('js-yaml');
const swaggerUi = require('swagger-ui-express');

const cfg = require('./src/config');
const rateLimit = require('./src/middleware/rateLimit');
const { notFound, errorHandler } = require('./src/middleware/error');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

// Swagger UI и сам файл спецификации
const openapi = yaml.load(fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.get('/openapi.yaml', (req, res) => res.sendFile(path.join(__dirname, 'openapi.yaml')));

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

app.listen(cfg.port, () => {
  console.log('Сервер запущен: http://localhost:' + cfg.port);
  console.log('Swagger UI:     http://localhost:' + cfg.port + '/docs');
});