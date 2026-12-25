'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const G = require('./game.js');

function openStore(file) {
  const db = new DatabaseSync(file);
  if (file !== ':memory:') { fs.chmodSync(file, 0o600); db.exec('PRAGMA journal_mode = WAL'); }
  db.exec(`PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS devices (hash TEXT PRIMARY KEY, name TEXT NOT NULL, seen INTEGER NOT NULL);`);
  // devices는 부모 페이지에 보여 줄 정보만 담는다. sessions를 바꾸지 않아 이전 버전으로 되돌려도 로그인이 유지된다.
  const q = {
    get: db.prepare('SELECT value FROM kv WHERE key = ?'),
    set: db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    session: db.prepare('SELECT role, expires FROM sessions WHERE hash = ? AND expires > ?'),
    addSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    extend: db.prepare('UPDATE sessions SET expires = ? WHERE hash = ?'),
    drop: db.prepare('DELETE FROM sessions WHERE hash = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires <= ?'),
    tidy: db.prepare('DELETE FROM devices WHERE hash NOT IN (SELECT hash FROM sessions)'),
    touch: db.prepare('INSERT INTO devices VALUES (?, ?, ?) ON CONFLICT(hash) DO UPDATE SET name = excluded.name, seen = excluded.seen'),
    devices: db.prepare('SELECT s.hash, s.role, d.name, d.seen FROM sessions s LEFT JOIN devices d ON d.hash = s.hash WHERE s.expires > ? ORDER BY d.seen IS NULL, d.seen DESC')
  };
  const get = (key) => { const r = q.get.get(key); return r ? JSON.parse(r.value) : null; };
  const set = (key, value) => { q.set.run(key, JSON.stringify(value)); };
  if (!get('state')) set('state', G.create());
  return {
    get, set,
    state: () => get('state'),
    session: (h, now) => q.session.get(h, now),
    addSession(h, role, expires, now) { q.purge.run(now); q.tidy.run(); q.addSession.run(h, role, expires); },
    extendSession: (h, expires) => { q.extend.run(expires, h); },
    dropSession: (h) => { q.drop.run(h); q.tidy.run(); },
    dropAllSessions: () => { db.exec('DELETE FROM sessions; DELETE FROM devices'); },
    touchDevice: (h, name, now) => { q.touch.run(h, name, now); },
    devices: (now) => q.devices.all(now),
    backupTo: (path) => { db.prepare('VACUUM INTO ?').run(path); },
    close: () => db.close()
  };
}
module.exports = { openStore };
