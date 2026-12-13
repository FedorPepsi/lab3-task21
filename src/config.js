require('dotenv').config();

module.exports = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_NAME || 'travel_agency',
  },
  rate: {
    windowMs: Number(process.env.RATE_WINDOW_MS) || 60000,
    max: Number(process.env.RATE_MAX) || 100,
    authMax: Number(process.env.RATE_AUTH_MAX) || 10,
  },
    databaseUrl: process.env.DATABASE_URL || '',
    dbSsl: process.env.DB_SSL === 'true',
    autoInitDb: process.env.AUTO_INIT_DB === 'true',
};