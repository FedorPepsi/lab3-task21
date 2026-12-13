
const { Pool } = require('pg');
const cfg = require('./config');

// Базовые параметры подключения
const base = cfg.databaseUrl
  ? { connectionString: cfg.databaseUrl }
  : cfg.db;

// Создание пула соединений
const pool = new Pool({
  ...base,
  ssl: cfg.dbSsl ? { rejectUnauthorized: false } : undefined,
  options: '-c search_path=travel,public',
});

async function withTx(fn) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await fn(client);

    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  withTx,
  pool
};
