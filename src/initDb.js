const fs = require('fs');
const path = require('path');
const { pool } = require('./db');

const FILES = ['deploy/00_extensions_schema.sql', '02_create_tables.sql', '03_seed.sql']
  .map((f) => path.join(__dirname, '..', 'db', f));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDb(tries = 30) {
  for (let i = 1; ; i++) {
    try { await pool.query('SELECT 1'); return; }
    catch (e) {
      if (i >= tries) throw e;
      console.log(`[init] БД недоступна (${i}/${tries}): ${e.message}`);
      await sleep(2000);
    }
  }
}

// Идемпотентно: если схема уже есть, ничего не делает
module.exports = async function initDb() {
  await waitForDb();
  const { rows } = await pool.query("SELECT to_regclass('travel.accounts') AS t");
  if (rows[0].t) { console.log('[init] схема уже существует, пропуск'); return; }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const f of FILES) {
      await client.query(fs.readFileSync(f, 'utf8'));
      console.log('[init] выполнен', path.basename(f));
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
};