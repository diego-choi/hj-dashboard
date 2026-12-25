'use strict';
process.env.TZ = 'Asia/Seoul';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { openStore } = require('../server/store.js'), { createApp } = require('../server/app.js'), { hash } = require('../server/auth.js');
const PASSWORD = crypto.randomBytes(12).toString('hex'), PIN = String(crypto.randomInt(1000, 10000)), WRONG = PIN === '1111' ? '2222' : '1111';
const root = path.join(__dirname, '..');

async function start(file = ':memory:', time = { now: Date.parse('2026-12-28T08:10:00+09:00') }, setup = {}) {
  const store = openStore(file);
  if (!store.get('secrets') && !setup.fresh) store.set('secrets', { password: await hash(PASSWORD), pin: await hash(PIN) });
  const server = createApp(store, { clock: () => time.now, allowSetup: setup.allow });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const client = (jar = {}) => {
    const call = async (method, url, body, headers = {}) => {
      const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map((x) => x.join('=')).join('; '), ...headers }, body: body && JSON.stringify(body) });
      const set = r.headers.getSetCookie();
      for (const c of set) { const [k, v] = c.split(';')[0].split('='); if (v) jar[k] = v; else delete jar[k]; }
      const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: r.status, url: r.url, data, set, headers: r.headers };
    };
    return { jar, get: (u, h) => call('GET', u, null, h), post: (u, b, h) => call('POST', u, b, h), act: (action, pin) => call('POST', '/api/action', { action, pin }) };
  };
  return { store, time, client, stop: () => new Promise((r) => { server.close(() => { store.close(); r(); }); server.closeAllConnections(); }) };
}
async function devices(s) {
  const parent = s.client(), kid = s.client();
  assert.equal((await parent.post('/api/login', { password: PASSWORD })).status, 200);
  await kid.post('/api/login', { password: PASSWORD }); await kid.post('/api/device', {});
  return { parent, kid };
}
const checkAll = async (c, date) => { let r; for (const id of ['t1', 't2', 't3', 't4']) r = await c.act({ type: 'check', date, id, on: true }); return r; };

test('로그인하지 않으면 상태·행동·백업을 쓸 수 없다', async () => {
  const s = await start(), c = s.client();
  for (const r of [await c.get('/api/state'), await c.act({ type: 'starter', id: 1 }), await c.post('/api/device', {}), await c.get('/api/backup'), await c.post('/api/login', { password: 'wrong' }), await c.post('/api/login', {})]) assert.equal(r.status, 401);
  c.jar.parent = 'fake'; assert.equal((await c.get('/api/state')).status, 401);
  await s.stop();
});
test('쿠키 속성과 출처 검사', async () => {
  const s = await start(), c = s.client(), r = await c.post('/api/login', { password: PASSWORD });
  assert.match(r.set[0], /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await c.post('/api/logout', {}, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await c.post('/api/logout', {}, { Origin: 'null' })).status, 400);
  assert.equal((await c.post('/api/logout', {}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await c.post('/api/action', { x: 'a'.repeat(20000) })).status, 413);
  await s.stop();
});
test('아이는 체크하고, 부모가 확인하면 EXP가 생기고, 두 번 눌러도 한 번만 쓰인다', async () => {
  const s = await start(), { parent, kid } = await devices(s);
  assert.equal((await kid.get('/api/state')).data.role, 'kid');
  for (const a of [{ type: 'grant', date: '2026-12-28' }, { type: 'settings', value: {} }, { type: 'deleteTask', id: 't1' }]) assert.equal((await kid.act(a)).status, 403);
  assert.equal((await kid.get('/api/backup')).status, 401);
  assert.deepEqual((await checkAll(kid, '2026-12-28')).data.pending, ['2026-12-28']);
  assert.equal((await parent.act({ type: 'confirm', date: '2026-12-28' })).data.exp, 200);
  await kid.act({ type: 'starter', id: 4 });
  for (const a of [{ type: 'feed', amount: 50, had: 200 }, { type: 'buy', ball: 'normal' }]) {
    const two = await Promise.all([kid.act(a), kid.act(a)]);
    assert.deepEqual(two.map((r) => r.status).sort(), [200, 409]);
  }
  assert.equal((await kid.get('/api/state')).data.exp, 50);
  await s.stop();
});
test('iPad에서는 PIN으로 확인하고, 다섯 번 틀리면 5분 막힌다', async () => {
  const s = await start(), { kid } = await devices(s), confirm = { type: 'confirm', date: '2026-12-28' };
  await checkAll(kid, '2026-12-28');
  assert.equal((await kid.act(confirm)).status, 403);
  const tries = await Promise.all(Array.from({ length: 8 }, () => kid.act(confirm, WRONG)));
  assert.equal(tries.filter((r) => r.status === 403).length, 4); assert.equal(tries.filter((r) => r.status === 429).length, 4);
  assert.equal((await kid.act(confirm, PIN)).status, 429);
  s.time.now += 5 * 60000 + 1;
  assert.equal((await kid.act(confirm, PIN)).data.exp, 200);
  await s.stop();
});
test('로그인은 주소별로 열 번까지 틀릴 수 있다', async () => {
  const s = await start(), c = s.client(), h = (ip) => ({ 'X-Forwarded-For': ip });
  const r = []; for (let i = 0; i < 11; i++) r.push((await c.post('/api/login', { password: 'x' }, h('9.9.9.' + i + ', 1.1.1.1'))).status);
  assert.deepEqual(r.slice(9), [401, 429]);
  assert.equal((await c.post('/api/login', { password: PASSWORD }, h('2.2.2.2'))).status, 200);
  await s.stop();
});
test('아이 기기에서 한 부모 로그인은 15분 뒤 풀리고 아이 등록은 남는다', async () => {
  const s = await start(), { kid } = await devices(s);
  await kid.post('/api/login', { password: PASSWORD });
  assert.equal((await kid.get('/api/state')).data.role, 'parent');
  s.time.now += 15 * 60000 + 1;
  assert.equal((await kid.get('/api/state')).data.role, 'kid');
  s.time.now += 40 * 86400000;
  const r = await kid.get('/api/state'); assert.equal(r.status, 200); assert.match(r.set[0], /^kid=/);
  await s.stop();
});
test('다시 켜도 남고, 백업·복원과 DB 백업이 된다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pokedex-')), file = path.join(dir, 'a.db');
  let s = await start(file); let { parent } = await devices(s);
  await parent.act({ type: 'starter', id: 25 });
  const jar = parent.jar, backup = (await parent.get('/api/backup')).data; await s.stop();
  s = await start(file); parent = s.client(jar);
  const st = (await parent.get('/api/state')).data; assert.equal(st.partner, 25); assert.ok(st.owned[25]); await s.stop();
  const env = { ...process.env, DB_FILE: path.join(dir, 'b.db'), NODE_NO_WARNINGS: '1' }, json = path.join(dir, 'b.json');
  fs.writeFileSync(json, JSON.stringify(backup));
  execFileSync(process.execPath, ['server/restore.js', json], { cwd: root, env });
  const copy = execFileSync(process.execPath, ['server/backup.js', path.join(dir, 'backups')], { cwd: root, env }).toString().trim();
  const restored = openStore(copy); assert.deepEqual(restored.state(), { ...backup, rev: backup.rev + 1 }); restored.close();
  fs.writeFileSync(json, '{"tasks":[]}');
  assert.throws(() => execFileSync(process.execPath, ['server/restore.js', json], { cwd: root, env, stdio: 'pipe' }));
});
test('화면 파일만 열리고 서버 파일은 열리지 않는다', async () => {
  const s = await start(), c = s.client(), r = await c.get('/');
  assert.equal(r.status, 200); assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await c.get('/', { 'If-None-Match': r.headers.get('etag') })).status, 304);
  for (const u of ['/server/app.js', '/..%2fserver/app.js', '/%2e%2e/package.json', '/data.db', '/.git/config']) assert.equal((await c.get(u)).status, 404);
  await s.stop();
});
test('브라우저 첫 설정은 허용한 서버에서 한 번만 된다', async () => {
  const good = { password: PASSWORD, pin: PIN };
  let s = await start(undefined, undefined, { fresh: true }), c = s.client();
  assert.equal((await c.get('/api/state')).data.setup, false); assert.equal((await c.post('/api/setup', good)).status, 403); await s.stop();
  s = await start(undefined, undefined, { fresh: true, allow: true }); c = s.client();
  assert.equal((await c.get('/api/state')).data.setup, true);
  for (const bad of [{ password: 'short', pin: PIN }, { password: PASSWORD, pin: '12' }, { password: PASSWORD, pin: 1234 }, {}]) assert.equal((await c.post('/api/setup', bad)).status, 400);
  const two = await Promise.all([c.post('/api/setup', good), c.post('/api/setup', good)]);
  assert.deepEqual(two.map((r) => r.status).sort(), [200, 403]);
  assert.equal((await c.get('/api/state')).data.setup, false);
  assert.equal((await c.post('/api/login', { password: PASSWORD })).status, 200);
  await s.stop();
});
test('부모는 연결된 기기를 보고 해제할 수 있다', async () => {
  const s = await start(), { parent, kid } = await devices(s), tab = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36' };
  s.time.now += 6 * 60000; await kid.get('/api/state', tab);
  for (const c of [kid, s.client()]) { assert.equal((await c.get('/api/devices')).status, 401); assert.equal((await c.post('/api/devices/remove', { id: 'x' })).status, 401); }
  // 이 기능이 생기기 전에 등록한 기기도 나온다.
  s.store.addSession('f'.repeat(64), 'kid', s.time.now + 1e9, s.time.now);
  const list = (await parent.get('/api/devices')).data.devices, old = list.find((d) => d.seen === null), now = list.find((d) => d.role === 'kid' && d.seen);
  assert.equal(list.length, 3); assert.equal(old.name, null); assert.equal(now.name, '안드로이드 태블릿 · Chrome'); assert.equal(now.seen, s.time.now);
  assert.deepEqual(list.filter((d) => d.mine).map((d) => d.role), ['parent']);
  assert.ok(!JSON.stringify(list).includes('f'.repeat(17)));
  assert.equal((await parent.post('/api/devices/remove', { id: list.find((d) => d.mine).id })).status, 400);
  for (const id of [undefined, '', 'nope', 5]) assert.equal((await parent.post('/api/devices/remove', { id })).data.devices.length, 3);
  assert.equal((await parent.post('/api/devices/remove', { id: old.id })).data.devices.length, 2);
  assert.equal((await kid.get('/api/state')).status, 200);
  await parent.post('/api/devices/remove', { id: now.id });
  assert.equal((await kid.get('/api/state')).status, 401); assert.equal((await kid.act({ type: 'starter', id: 4 })).status, 401); assert.equal((await parent.get('/api/state')).status, 200);
  await s.stop();
});
test('해제하는 동안 보내던 요청도 막는다', async () => {
  const s = await start(), { parent, kid } = await devices(s), other = s.client();
  await other.post('/api/login', { password: PASSWORD });
  const base = new URL((await parent.get('/api/state')).url), http = require('node:http');
  // 본문을 반만 보내 두고, 그 사이에 해제한 뒤 나머지를 보낸다.
  const slow = async (c, role, url, body, before = () => {}) => {
    const text = JSON.stringify(body), req = http.request({ host: base.hostname, port: base.port, path: url, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text), Cookie: `${role}=${c.jar[role]}` } });
    const done = new Promise((ok, no) => { req.on('response', (r) => { r.resume(); ok(r); }); req.on('error', no); });
    req.write(text.slice(0, 1)); await new Promise((r) => setTimeout(r, 60));
    await before(); req.end(text.slice(1)); return done;
  };
  const remove = (role) => async () => { for (const d of (await parent.get('/api/devices')).data.devices) if (d.role === role && !d.mine) await parent.post('/api/devices/remove', { id: d.id }); };
  assert.equal((await slow(kid, 'kid', '/api/action', { action: { type: 'starter', id: 4 } }, remove('kid'))).statusCode, 401);
  const r = await slow(other, 'parent', '/api/device', {}, remove('parent'));
  assert.equal(r.statusCode, 401); assert.equal(r.headers['set-cookie'], undefined);
  assert.equal((await parent.get('/api/devices')).data.devices.length, 1);
  await s.stop();
});
test('PIN을 확인하는 동안 해제되면 EXP를 주지 않는다', async () => {
  const s = await start(), { kid } = await devices(s);
  await checkAll(kid, '2026-12-28');
  const get = s.store.get; // PIN 해시를 읽은 직후, 비교가 끝나기 전에 해제한다.
  s.store.get = (k) => { if (k === 'secrets') s.store.dropAllSessions(); return get(k); };
  assert.equal((await kid.act({ type: 'confirm', date: '2026-12-28' }, PIN)).status, 401);
  assert.equal(s.store.state().exp, 100);
  await s.stop();
});
