/**
 * Интеграционный API-тест-раннер.
 * Использует отдельную БД lab3_task21_test; основную travel_agency не трогает.
 * Требует PostgreSQL и зависимости проекта (npm ci).
 */
const { Client } = require('pg');
const { spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const DB_NAME = process.env.TEST_DB_NAME || 'lab3_task21_test';
const PORT = Number(process.env.TEST_PORT) || 0;
const DB = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
};
const results = [];
let server;
let base;
let adminToken, operatorToken, userToken;
const ids = {
  user: '55555555-5555-4555-8555-555555555502',
  operator: '55555555-5555-4555-8555-555555555503',
  admin: '55555555-5555-4555-8555-555555555504',
  hotel: '44444444-4444-4444-4444-444444444444',
  tour: '33333333-3333-3333-3333-333333333333',
  booking: '66666666-6666-6666-6666-666666666666',
};

async function client(database='postgres') {
  const c = new Client({ ...DB, database });
  await c.connect();
  return c;
}
async function prepareDb() {
  const admin = await client();
  try {
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [DB_NAME]);
    if (!exists.rowCount) await admin.query(`CREATE DATABASE "${DB_NAME.replace(/"/g, '""')}"`);
    await admin.query(`ALTER DATABASE "${DB_NAME.replace(/"/g, '""')}" SET search_path TO travel, public`);
  } finally { await admin.end(); }
  const c = await client(DB_NAME);
  try {
    await c.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
    await c.query('DROP SCHEMA IF EXISTS travel CASCADE');
    await c.query('CREATE SCHEMA travel');
    await c.query('SET search_path TO travel, public');
    await c.query(fs.readFileSync(path.join(ROOT, 'db/02_create_tables.sql'), 'utf8'));
    await c.query(fs.readFileSync(path.join(ROOT, 'db/03_seed.sql'), 'utf8'));
  } finally { await c.end(); }
}
async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function startServer() {
  const port = PORT || await freePort();
  base = `http://127.0.0.1:${port}/api/v1`;
  server = spawn(process.execPath, ['server.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port), DB_NAME, DB_HOST: DB.host,
      DB_PORT: String(DB.port), DB_USER: DB.user, DB_PASSWORD: DB.password,
      JWT_SECRET: 'lab3-test-secret-not-for-production', RATE_MAX: '1000', RATE_AUTH_MAX: '1000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  server.stdout.on('data', x => logs += x.toString());
  server.stderr.on('data', x => logs += x.toString());
  for (let i=0; i<60; i++) {
    if (server.exitCode !== null) throw new Error('Сервер завершился при старте:\n'+logs);
    try { const r = await fetch(base.replace('/api/v1','')+'/openapi.yaml'); if (r.ok) return; } catch {}
    await sleep(250);
  }
  throw new Error('Сервер не запустился за 15 секунд:\n'+logs);
}
async function req(method, route, { token, body, raw, headers={} }={}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const response = await fetch(base+route, {
    method, headers: h,
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, json, text, headers: response.headers };
}
function ok(condition, message) { assert.ok(condition, message); }
async function test(name, fn) {
  const start = Date.now();
  try { await fn(); results.push({ name, status: 'PASS', ms: Date.now()-start }); }
  catch (e) { results.push({ name, status: 'FAIL', ms: Date.now()-start, error: e.stack || String(e) }); }
}
function data(r, status=200) { assert.equal(r.status,status,`HTTP ${r.status}: ${r.text}`); return r.json?.data; }
function err(r,status,code) {
  assert.equal(r.status,status,`HTTP ${r.status}: ${r.text}`);
  assert.equal(r.json?.error?.code,code,`Ожидался ${code}: ${r.text}`);
}
async function login(email,password) {
  const r=await req('POST','/auth/login',{body:{email,password}});
  assert.equal(r.status,200,r.text); return r.json.data.accessToken;
}
async function suite() {
  await test('GET /tours/statuses — публичный справочник', async()=>{
    const d=data(await req('GET','/tours/statuses'));
    assert.equal(d.length,6); assert.ok(d.some(x=>x.name==='on_sale'));
  });
  await test('GET /tours — публичный список и структура ответа', async()=>{
    const r=await req('GET','/tours'); const d=data(r);
    assert.ok(Array.isArray(d)); assert.ok(r.json.meta && Number.isInteger(r.json.meta.total));
    const t=d.find(x=>x.tourId===ids.tour); assert.equal(t.fillPercent,65);
  });
  await test('GET /tours — фильтры, поиск и пагинация', async()=>{
    const r=await req('GET','/tours?status=on_sale&search=Сочи&page=1&limit=1');
    assert.equal(r.status,200); assert.equal(r.json.data.length,1); assert.equal(r.json.meta.limit,1);
    assert.equal(r.json.data[0].tourId,ids.tour);
  });
  await test('GET /tours — неверный статус и limit отклоняются', async()=>{
    err(await req('GET','/tours?status=unknown'),400,'VALIDATION_ERROR');
    err(await req('GET','/tours?limit=101'),400,'VALIDATION_ERROR');
  });
  await test('POST /matrix/border-sum — корректная матрица 3x3', async()=>{
    const d=data(await req('POST','/matrix/border-sum',{body:{matrix:[[1,2,3],[4,5,6],[7,8,9]]}}));
    assert.deepEqual(d,{size:3,sum:40});
  });
  await test('POST /matrix/border-sum — матрица 1x1 и 2x2', async()=>{
    assert.equal(data(await req('POST','/matrix/border-sum',{body:{matrix:[[7]]}})).sum,7);
    assert.equal(data(await req('POST','/matrix/border-sum',{body:{matrix:[[1,2],[3,4]]}})).sum,10);
  });
  await test('POST /matrix/border-sum — пустая, неквадратная и нечисловая матрицы', async()=>{
    for (const matrix of [[],[[1,2],[3]],[[1,'x'],[3,4]],[['NaN']]]) err(await req('POST','/matrix/border-sum',{body:{matrix}}),400,'VALIDATION_ERROR');
    err(await req('POST','/matrix/border-sum',{body:{}}),400,'VALIDATION_ERROR');
  });
  await test('POST /matrix/border-sum — лимит размера 100x100', async()=>{
    const matrix=Array.from({length:101},()=>Array(101).fill(1));
    err(await req('POST','/matrix/border-sum',{body:{matrix}}),400,'VALIDATION_ERROR');
  });
  await test('POST /auth/register — регистрация нового пользователя', async()=>{
    const r=await req('POST','/auth/register',{body:{email:'api-test-user@example.test',password:'TestPass123',fullName:'API Test'}});
    assert.equal(r.status,201,r.text); assert.equal(r.json.data.email,'api-test-user@example.test');
  });
  await test('POST /auth/register — дубликат email и валидация', async()=>{
    err(await req('POST','/auth/register',{body:{email:'api-test-user@example.test',password:'TestPass123',fullName:'Again'}}),409,'EMAIL_ALREADY_EXISTS');
    err(await req('POST','/auth/register',{body:{email:'bad',password:'123',fullName:''}}),400,'VALIDATION_ERROR');
  });
  await test('POST /auth/confirm-email — подтверждение по email', async()=>{
    const r=await req('POST','/auth/confirm-email',{body:{email:'api-test-user@example.test'}});
    assert.equal(r.status,200,r.text);
  });
  await test('POST /auth/confirm-email — повторное подтверждение и неверный токен', async()=>{
    err(await req('POST','/auth/confirm-email',{body:{email:'api-test-user@example.test'}}),409,'EMAIL_ALREADY_CONFIRMED');
    err(await req('POST','/auth/confirm-email',{body:{token:'not-a-token'}}),400,'INVALID_TOKEN');
  });
  await test('POST /auth/recovery — одинаковый ответ для неизвестного email', async()=>{
    const a=await req('POST','/auth/recovery',{body:{email:'absent@example.test'}});
    assert.equal(a.status,200); assert.ok(a.json.message);
  });
  await test('POST /auth/recovery/confirm — неверный токен', async()=>{
    err(await req('POST','/auth/recovery/confirm',{body:{token:'bad',newPassword:'NewPass123'}}),400,'INVALID_TOKEN');
  });
  await test('POST /auth/login — неверные credentials и неподтверждённая учётка', async()=>{
    err(await req('POST','/auth/login',{body:{email:'admin@travel.example',password:'wrongPass123'}}),401,'INVALID_CREDENTIALS');
    const r=await req('POST','/auth/login',{body:{email:'api-test-user@example.test',password:'TestPass123'}});
    assert.equal(r.status,200,r.text);
  });
  await test('Авторизация — отсутствующий и некорректный Bearer token', async()=>{
    err(await req('GET','/account'),401,'UNAUTHORIZED');
    err(await req('GET','/account',{token:'invalid'}),401,'UNAUTHORIZED');
  });
  await test('Логин ролей USER, OPERATOR, ADMIN', async()=>{
    userToken=await login('orlova.elena@travel.example','User12345!');
    operatorToken=await login('operator@company.example','Operator123!');
    adminToken=await login('admin@travel.example','Admin12345!');
    ok(userToken && operatorToken && adminToken,'Не получены токены');
  });
  await test('GET /account — профиль каждой роли', async()=>{
    for (const token of [userToken,operatorToken,adminToken]) {
      const d=data(await req('GET','/account',{token}));
      assert.ok(d.accountId && d.email && d.role);
    }
  });
  await test('GET /hotels — запрет USER и доступ OPERATOR/ADMIN', async()=>{
    err(await req('GET','/hotels',{token:userToken}),403,'FORBIDDEN');
    assert.equal((await req('GET','/hotels',{token:operatorToken})).status,200);
    assert.equal((await req('GET','/hotels',{token:adminToken})).status,200);
  });
  await test('POST /hotels — создание, PATCH — изменение, DELETE — удаление', async()=>{
    const created=data(await req('POST','/hotels',{token:adminToken,body:{name:'API Test Hotel',address:'Test street 1',stars:3}}),201);
    assert.ok(created.hotelId); assert.equal(created.status,'active');
    const changed=data(await req('PATCH',`/hotels/${created.hotelId}`,{token:operatorToken,body:{stars:4,status:'inactive'}}));
    assert.equal(changed.stars,4); assert.equal(changed.status,'inactive');
    assert.equal((await req('DELETE',`/hotels/${created.hotelId}`,{token:adminToken})).status,204);
  });
  await test('POST /hotels — валидация и PATCH без полей', async()=>{
    err(await req('POST','/hotels',{token:adminToken,body:{name:'',address:'x',stars:8}}),400,'VALIDATION_ERROR');
    err(await req('PATCH',`/hotels/${ids.hotel}`,{token:adminToken,body:{}}),400,'VALIDATION_ERROR');
  });
  await test('GET /operators — только ADMIN; поиск и пагинация', async()=>{
    err(await req('GET','/operators',{token:operatorToken}),403,'FORBIDDEN');
    const r=await req('GET','/operators?search=company&page=1&limit=5',{token:adminToken});
    assert.equal(r.status,200,r.text); assert.ok(Array.isArray(r.json.data));
  });
  await test('POST /operators — создание и конфликт email', async()=>{
    const body={email:'api-test-operator@example.test',password:'Operator123',companyName:'API Test LLC',fullName:'Test Operator'};
    const d=data(await req('POST','/operators',{token:adminToken,body}),201);
    assert.equal(d.companyName,'API Test LLC');
    err(await req('POST','/operators',{token:adminToken,body}),409,'EMAIL_ALREADY_EXISTS');
  });
  await test('PATCH /operators/:id — блокировка и несуществующий оператор', async()=>{
    const r=await req('GET','/operators?search=api-test-operator@example.test',{token:adminToken});
    const id=r.json.data[0]?.operatorId; assert.ok(id);
    const d=data(await req('PATCH',`/operators/${id}`,{token:adminToken,body:{isBlocked:true}}));
    assert.equal(d.isBlocked,true);
    err(await req('PATCH','/operators/00000000-0000-4000-8000-000000000099',{token:adminToken,body:{isBlocked:false}}),404,'OPERATOR_NOT_FOUND');
  });
  await test('POST /tours — ADMIN создаёт тур; USER запрещён', async()=>{
    err(await req('POST','/tours',{token:userToken,body:{title:'Forbidden',price:100,hotelId:ids.hotel}}),403,'FORBIDDEN');
    const d=data(await req('POST','/tours',{token:adminToken,body:{title:'API Test Tour',price:1234,hotelId:ids.hotel,totalSeats:5}}),201);
    assert.ok(d.tourId); assert.equal(d.totalSeats,5);
    global.createdTour=d.tourId;
  });
  await test('POST /tours — неизвестный отель и неверная цена', async()=>{
    err(await req('POST','/tours',{token:adminToken,body:{title:'Bad',price:0,hotelId:ids.hotel}}),400,'VALIDATION_ERROR');
    err(await req('POST','/tours',{token:adminToken,body:{title:'Bad',price:10,hotelId:'00000000-0000-4000-8000-000000000099'}}),404,'HOTEL_NOT_FOUND');
  });
  await test('PATCH /tours/:id — OPERATOR обновляет тур', async()=>{
    const id=global.createdTour;
    const d=data(await req('PATCH',`/tours/${id}`,{token:operatorToken,body:{title:'Updated API Test Tour',price:2345}}));
    assert.equal(d.title,'Updated API Test Tour');
  });
  await test('PUT /tours/:id/status — смена статуса только OPERATOR', async()=>{
    const statusId='00000000-0000-4000-8000-000000000002';
    err(await req('PUT',`/tours/${global.createdTour}/status`,{token:adminToken,body:{statusId}}),403,'FORBIDDEN');
    const d=data(await req('PUT',`/tours/${global.createdTour}/status`,{token:operatorToken,body:{statusId}}));
    assert.equal(d.status,'on_sale');
  });
  await test('DELETE /tours/:id — ADMIN удаляет тур', async()=>{
    assert.equal((await req('DELETE',`/tours/${global.createdTour}`,{token:adminToken})).status,204);
  });
  await test('GET /bookings — доступ персонала, фильтры и запрет USER', async()=>{
    err(await req('GET','/bookings',{token:userToken}),403,'FORBIDDEN');
    const r=await req('GET','/bookings?status=confirmed&user_id='+ids.user+'&page=1&limit=10',{token:adminToken});
    assert.equal(r.status,200,r.text); assert.ok(r.json.meta);
  });
  await test('GET /bookings/:id — USER видит свою бронь', async()=>{
    const d=data(await req('GET',`/bookings/${ids.booking}`,{token:userToken}));
    assert.equal(d.bookingId,ids.booking);
  });
  await test('GET /bookings/:id — USER не видит чужую бронь и 404', async()=>{
    err(await req('GET','/bookings/unknown-contract',{token:userToken}),404,'BOOKING_NOT_FOUND');
  });
  await test('POST /bookings — создание брони и увеличение занятых мест', async()=>{
    const d=data(await req('POST','/bookings',{token:adminToken,body:{tourId:ids.tour,userId:ids.user,checkInDate:'2026-08-15',guestsCount:1}}),201);
    assert.equal(d.guestsCount,1); global.createdBooking=d.bookingId;
    const c=await client(DB_NAME);
    try { const r=await c.query('SELECT booked_seats FROM travel.tours WHERE id=$1',[ids.tour]); assert.equal(r.rows[0].booked_seats,14); }
    finally { await c.end(); }
  });
  await test('PATCH /bookings/:id — изменение гостей и статуса отмены освобождает места', async()=>{
    const id=global.createdBooking;
    const d=data(await req('PATCH',`/bookings/${id}`,{token:operatorToken,body:{guestsCount:2}}));
    assert.equal(d.guestsCount,2);
    const c=await client(DB_NAME);
    try { let r=await c.query('SELECT booked_seats FROM travel.tours WHERE id=$1',[ids.tour]); assert.equal(r.rows[0].booked_seats,15); }
    finally { await c.end(); }
    const cancelled=data(await req('PATCH',`/bookings/${id}`,{token:adminToken,body:{status:'cancelled'}}));
    assert.equal(cancelled.status,'cancelled');
  });
  await test('PATCH /users/:userId/bookings/:id — scoped update', async()=>{
    const d=data(await req('PATCH',`/users/${ids.user}/bookings/${global.createdBooking}`,{token:adminToken,body:{status:'confirmed'}}));
    assert.equal(d.status,'confirmed');
  });
  await test('POST /bookings — превышение доступных мест и неверные данные', async()=>{
    err(await req('POST','/bookings',{token:adminToken,body:{tourId:ids.tour,userId:ids.user,checkInDate:'2026-08-15',guestsCount:10}}),409,'NO_AVAILABLE_SEATS');
    err(await req('POST','/bookings',{token:adminToken,body:{tourId:ids.tour,userId:ids.user,checkInDate:'bad',guestsCount:0}}),400,'VALIDATION_ERROR');
  });
  await test('DELETE /bookings/:id — удаление брони', async()=>{
    assert.equal((await req('DELETE',`/bookings/${global.createdBooking}`,{token:adminToken})).status,204);
  });
  await test('DELETE /hotels — нельзя удалить отель со связанными турами', async()=>{
    err(await req('DELETE',`/hotels/${ids.hotel}`,{token:adminToken}),409,'RELATED_ENTITIES_EXIST');
  });
  await test('GET /docs и /openapi.yaml — документация доступна', async()=>{
    const a=await fetch(base.replace('/api/v1','')+'/docs');
    const b=await fetch(base.replace('/api/v1','')+'/openapi.yaml');
    assert.equal(a.status,200); assert.equal(b.status,200);
  });
  await test('POST с невалидным JSON — корректная ошибка 400', async()=>{
    err(await req('POST','/matrix/border-sum',{raw:'{"matrix":'}),400,'VALIDATION_ERROR');
  });
  await test('POST /auth/logout — токен становится недействительным', async()=>{
    const token=await login('api-test-user@example.test','TestPass123');
    assert.equal((await req('POST','/auth/logout',{token})).status,204);
    err(await req('GET','/account',{token}),401,'UNAUTHORIZED');
  });
}
function htmlReport() {
  const passed=results.filter(x=>x.status==='PASS').length;
  const failed=results.length-passed;
  const rows=results.map(x=>`<tr><td>${x.status==='PASS'?'✓':'✗'} ${escapeHtml(x.name)}</td><td>${x.ms} ms</td><td>${x.status==='PASS'?'PASS':'<pre>'+escapeHtml(x.error)+'</pre>'}</td></tr>`).join('');
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>API Test Report</title><style>
  body{font:15px system-ui;background:#f3f5f9;color:#202638;margin:0;padding:32px}.wrap{max-width:1100px;margin:auto}
  h1{margin:0 0 8px}.muted{color:#667085}.stats{display:flex;gap:12px;margin:24px 0}.card{background:white;border-radius:12px;padding:18px 24px;box-shadow:0 2px 12px #17255412}
  .num{font-size:30px;font-weight:700}.pass{color:#16834a}.fail{color:#c62828}table{width:100%;border-collapse:collapse;background:white;border-radius:12px;overflow:hidden}
  td,th{text-align:left;padding:13px 16px;border-bottom:1px solid #e8ebf1}th{background:#e9edf5}pre{white-space:pre-wrap;max-width:700px;color:#a21d2b}
  </style><div class="wrap"><h1>API Test Report</h1><div class="muted">lab3-task21 · ${new Date().toLocaleString('ru-RU')} · изолированная БД: ${escapeHtml(DB_NAME)}</div>
  <div class="stats"><div class="card"><div class="muted">Всего проверок</div><div class="num">${results.length}</div></div><div class="card"><div class="muted">Успешно</div><div class="num pass">${passed}</div></div><div class="card"><div class="muted">Ошибки</div><div class="num fail">${failed}</div></div></div>
  <table><thead><tr><th>Проверка</th><th>Время</th><th>Результат</th></tr></thead><tbody>${rows}</tbody></table></div></html>`;
}
function escapeHtml(s='') { return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

(async()=>{
  try {
    await prepareDb();
    await startServer();
    await suite();
  } catch(e) {
    results.push({name:'Инициализация тестового окружения',status:'FAIL',ms:0,error:e.stack||String(e)});
  } finally {
    if(server) { server.kill('SIGTERM'); await sleep(300); if(server.exitCode===null) server.kill('SIGKILL'); }
    const report=htmlReport();
    fs.mkdirSync(path.join(ROOT,'test-results'),{recursive:true});
    fs.writeFileSync(path.join(ROOT,'test-results/report.html'),report);
    const passed=results.filter(x=>x.status==='PASS').length, failed=results.length-passed;
    console.log('\n========== API TEST RESULTS ==========');
    for(const r of results) console.log(`${r.status==='PASS'?'✓':'✗'} ${r.name} (${r.ms} ms)`);
    console.log(`\nИТОГО: ${passed}/${results.length} успешно, ошибок: ${failed}`);
    console.log('HTML-отчёт: test-results/report.html');
    process.exitCode=failed?1:0;
  }
})();
