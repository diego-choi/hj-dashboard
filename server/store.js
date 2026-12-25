'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const G = require('./game.js');

function openStore(file) {
  const db = new DatabaseSync(file);
  if (file !== ':memory:') { fs.chmodSync(file, 0o600); db.exec('PRAGMA journal_mode = WAL'); }
  db.exec(`PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL);`);
  const q = {
    get: db.prepare('SELECT value FROM kv WHERE key = ?'),
    set: db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    session: db.prepare('SELECT role, expires FROM sessions WHERE hash = ? AND expires > ?'),
    addSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    extend: db.prepare('UPDATE sessions SET expires = ? WHERE hash = ?'),
    drop: db.prepare('DELETE FROM sessions WHERE hash = ?'),
    purge: db.prepare('DELETE FROM sessions WHERE expires <= ?')
  };
  const get = (key) => { const r = q.get.get(key); return r ? JSON.parse(r.value) : null; };
  const set = (key, value) => { q.set.run(key, JSON.stringify(value)); };
  if (!get('state')) set('state', G.create());
  return {
    get, set,
    state: () => get('state'),
    session: (h, now) => q.session.get(h, now),
    addSession(h, role, expires, now) { q.purge.run(now); q.addSession.run(h, role, expires); },
    extendSession: (h, expires) => { q.extend.run(expires, h); },
    dropSession: (h) => { q.drop.run(h); },
    dropAllSessions: () => { db.exec('DELETE FROM sessions'); },
    backupTo: (path) => { db.prepare('VACUUM INTO ?').run(path); },
    close: () => db.close()
  };
}
module.exports = { openStore };
