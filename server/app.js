'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const G = require('./game.js');
const A = require('./auth.js');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const PARENT_MS = 90 * DAY, PARENT_ON_KID_MS = 15 * MIN, KID_MS = 390 * DAY;
const HEADERS = {
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https://raw.githubusercontent.com; style-src 'self' 'unsafe-inline'; " +
    "connect-src 'self' https://raw.githubusercontent.com https://api.open-meteo.com https://air-quality-api.open-meteo.com; " +
    "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};

/* 정적 파일은 시작할 때 모두 읽어 둔다. 목록에 없는 경로는 열리지 않는다. */
function loadStatic() {
  const files = new Map();
  for (const name of fs.readdirSync(PUBLIC, { recursive: true })) {
    const full = path.join(PUBLIC, name), type = TYPES[path.extname(name)];
    if (!type || !fs.statSync(full).isFile()) continue;
    const body = fs.readFileSync(full);
    files.set('/' + name.split(path.sep).join('/'), { body, type, etag: '"' + crypto.createHash('sha1').update(body).digest('hex') + '"' });
  }
  files.set('/', files.get('/index.html'));
  // 파일이 하나라도 바뀌면 서비스 워커의 캐시 이름도 바뀌어 새 버전을 받는다.
  const all = crypto.createHash('sha1');
  for (const key of [...files.keys()].sort()) all.update(key).update(files.get(key).body);
  const sw = files.get('/sw.js'), version = all.digest('hex').slice(0, 12);
  sw.body = Buffer.from(sw.body.toString().replace(/__VERSION__/g, version)); sw.etag = '"' + version + '"';
  return files;
}

// 부모가 기기를 알아볼 만큼만 적는다. 태블릿은 데스크톱 모드에서 컴퓨터처럼 알려 오기도 한다.
function deviceName(ua = '') {
  const kind = [[/iPad/, 'iPad'], [/iPhone/, 'iPhone'], [/Android.*Mobile/, '안드로이드 휴대폰'], [/Android/, '안드로이드 태블릿'], [/Macintosh/, 'Mac 또는 iPad'], [/Windows/, 'Windows PC'], [/Linux|CrOS/, '태블릿 또는 컴퓨터']].find((x) => x[0].test(ua));
  const app = [[/SamsungBrowser/, '삼성 인터넷'], [/Edg/, 'Edge'], [/Chrome|CriOS/, 'Chrome'], [/Firefox|FxiOS/, 'Firefox'], [/Safari/, 'Safari']].find((x) => x[0].test(ua));
  return (kind ? kind[1] : '알 수 없는 기기') + (app ? ' · ' + app[1] : '');
}

function createApp(store, { clock = Date.now, allowSetup = false } = {}) {
  const files = loadStatic();
  const loginLimit = A.limiter(10, 15 * MIN, clock), pinLimit = A.limiter(5, 5 * MIN, clock);
  const touched = new Map();
  // 마지막으로 쓴 때를 5분에 한 번만 적는다.
  function touch(req, who) {
    for (const s of Object.values(who)) {
      if (clock() - (touched.get(s.hash) || 0) < 5 * MIN) continue;
      touched.set(s.hash, clock());
      store.touchDevice(s.hash, deviceName(req.headers['user-agent']), clock());
    }
  }
  const mine = (who, hash) => Object.values(who).some((s) => s.hash === hash);
  const deviceList = (who) => store.devices(clock()).map((d) => ({ id: d.hash.slice(0, 16), role: d.role, name: d.name, seen: d.seen, mine: mine(who, d.hash) }));

  function send(res, status, data, headers = {}) {
    const body = data === undefined ? '' : JSON.stringify(data);
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(body);
  }
  const cookie = (role, value, ms) => `${role}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(ms / 1000)}`;

  function sessions(req) {
    const out = {};
    for (const part of (req.headers.cookie || '').split(';')) {
      const [role, token] = part.trim().split('=');
      if ((role !== 'parent' && role !== 'kid') || !token) continue;
      const hash = A.tokenHash(token), row = store.session(hash, clock());
      if (row && row.role === role) out[role] = { hash, token, expires: row.expires };
    }
    return out;
  }
  function open(role, ms) {
    const token = A.newToken();
    store.addSession(A.tokenHash(token), role, clock() + ms, clock());
    return cookie(role, token, ms);
  }
  // 브라우저에서 비밀번호를 처음 정하는 화면. 내 컴퓨터에서 써볼 때만 켜고, 한 번 정하면 닫힌다.
  const needsSetup = () => allowSetup && !store.get('secrets');
  const payload = (who, state = store.state()) => ({ ...G.view(state, new Date(clock())), role: who.parent ? 'parent' : 'kid', kidDevice: !!who.kid });

  async function readJson(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw new G.GameError('잘못된 요청이에요.', 415);
    const chunks = []; let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 16384) throw new G.GameError('요청이 너무 커요.', 413);
      chunks.push(c);
    }
    try { const v = JSON.parse(Buffer.concat(chunks).toString()); if (v && typeof v === 'object') return v; } catch { /* 아래에서 처리 */ }
    throw new G.GameError('잘못된 요청이에요.');
  }
  // Caddy가 마지막에 붙인 주소만 믿는다. 앞부분은 보내는 쪽이 꾸밀 수 있다.
  const clientIp = (req) => (req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;

  async function api(req, res, url) {
    let who = sessions(req);
    touch(req, who);
    if (req.method === 'GET' && url.pathname === '/api/state') {
      if (!who.parent && !who.kid) return send(res, 401, { error: '로그인이 필요해요.', setup: needsSetup() });
      const headers = {};
      // 아이 기기는 쓰는 동안 등록이 풀리지 않게 한 달마다 늘려 준다.
      if (who.kid && who.kid.expires - clock() < KID_MS - 30 * DAY) {
        store.extendSession(who.kid.hash, clock() + KID_MS);
        headers['Set-Cookie'] = cookie('kid', who.kid.token, KID_MS);
      }
      return send(res, 200, payload(who), headers);
    }
    if (req.method === 'GET' && url.pathname === '/api/backup') {
      if (!who.parent) return send(res, 401, { error: '로그인이 필요해요.' });
      return send(res, 200, store.state(), { 'Content-Disposition': 'attachment; filename="hj-dashboard-backup.json"' });
    }
    if (req.method === 'GET' && url.pathname === '/api/devices') {
      if (!who.parent) return send(res, 401, { error: '로그인이 필요해요.' });
      return send(res, 200, { devices: deviceList(who) });
    }
    if (req.method !== 'POST') return send(res, 404, { error: '없는 주소예요.' });
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, { error: '허용되지 않은 요청이에요.' });
    const body = await readJson(req);
    // 기다리는 동안 기기가 해제됐을 수 있어, await 뒤에는 권한을 다시 확인한다.
    who = sessions(req);

    if (url.pathname === '/api/setup') {
      const { password, pin } = body;
      if (!needsSetup()) return send(res, 403, { error: '이미 설정했거나 여기서는 정할 수 없어요.' });
      if (typeof password !== 'string' || password.length < 10 || password.length > 200) return send(res, 400, { error: '비밀번호는 10자 이상이어야 해요.' });
      if (!/^\d{4}$/.test(typeof pin === 'string' ? pin : '')) return send(res, 400, { error: 'PIN은 숫자 4자리여야 해요.' });
      const secrets = { password: await A.hash(password), pin: await A.hash(pin) };
      if (!needsSetup()) return send(res, 403, { error: '이미 설정했어요.' });
      store.set('secrets', secrets);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/login') {
      const secrets = store.get('secrets'), ip = clientIp(req);
      if (!secrets) return send(res, 503, { error: '서버에 비밀번호가 아직 설정되지 않았어요.' });
      if (!loginLimit.take(ip)) return send(res, 429, { error: '여러 번 틀렸어요. 15분 뒤에 다시 해 주세요.' });
      if (!await A.verify(body.password, secrets.password)) return send(res, 401, { error: '비밀번호가 맞지 않아요.' });
      who = sessions(req);
      loginLimit.clear(ip);
      if (who.parent) store.dropSession(who.parent.hash);
      return send(res, 200, { ok: true, kidDevice: !!who.kid }, { 'Set-Cookie': open('parent', who.kid ? PARENT_ON_KID_MS : PARENT_MS) });
    }
    if (url.pathname === '/api/logout') {
      if (who.parent) store.dropSession(who.parent.hash);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('parent', '', 0) });
    }
    if (url.pathname === '/api/device') {
      if (!who.parent) return send(res, 401, { error: '로그인이 필요해요.' });
      store.dropSession(who.parent.hash);
      if (who.kid) store.dropSession(who.kid.hash);
      return send(res, 200, { ok: true }, { 'Set-Cookie': [open('kid', KID_MS), cookie('parent', '', 0)] });
    }
    if (url.pathname === '/api/devices/remove') {
      if (!who.parent) return send(res, 401, { error: '로그인이 필요해요.' });
      const d = store.devices(clock()).find((x) => x.hash.slice(0, 16) === body.id);
      if (d && mine(who, d.hash)) return send(res, 400, { error: '지금 쓰는 기기는 해제할 수 없어요. 로그아웃을 눌러 주세요.' });
      if (d) { store.dropSession(d.hash); touched.delete(d.hash); }
      return send(res, 200, { devices: deviceList(who) });
    }
    if (url.pathname === '/api/action') {
      if (!who.parent && !who.kid) return send(res, 401, { error: '로그인이 필요해요.' });
      const action = body.action || {};
      let parent = !!who.parent;
      if (!parent && action.type === 'confirm') {
        if (!pinLimit.take('pin')) return send(res, 429, { error: 'PIN을 여러 번 틀렸어요. 5분 뒤에 다시 해 주세요.' });
        const secrets = store.get('secrets');
        if (!await A.verify(body.pin, secrets && secrets.pin)) return send(res, 403, { error: 'PIN이 맞지 않아요.' });
        who = sessions(req);
        if (!who.parent && !who.kid) return send(res, 401, { error: '로그인이 필요해요.' });
        pinLimit.clear('pin'); parent = true;
      }
      // 여기부터 저장까지는 동기 코드라 요청끼리 섞이지 않는다.
      const next = G.apply(store.state(), action, { now: new Date(clock()), parent });
      store.set('state', next);
      return send(res, 200, payload(who, next));
    }
    return send(res, 404, { error: '없는 주소예요.' });
  }

  function serveStatic(req, res, url) {
    const f = files.get(url.pathname);
    if (!f || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404, HEADERS); return res.end(); }
    const headers = { ...HEADERS, 'Content-Type': f.type, 'Cache-Control': 'no-cache', ETag: f.etag };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, headers);
    return res.end(req.method === 'HEAD' ? undefined : f.body);
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await api(req, res, url); else serveStatic(req, res, url);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof G.GameError) return send(res, e.status, { error: e.message });
      if (e.code === 'ERR_INVALID_URL') return send(res, 400, { error: '잘못된 요청이에요.' });
      console.error(e);
      send(res, 500, { error: '서버에 문제가 생겼어요.' });
    }
  });
}
module.exports = { createApp };
