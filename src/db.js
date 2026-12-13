const { Pool } = require('pg');
const cfg = require('./config');

const pool = new Pool(cfg.db);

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

module.exports = { query: (text, params) => pool.query(text, params), withTx, pool };