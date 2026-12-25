'use strict';
/* 사용법: node server/backup.js <폴더>   DB를 날짜 이름으로 복사하고 14개만 남긴다. */
const fs = require('node:fs'), path = require('node:path');
const { openStore } = require('./store.js');
const dir = process.argv[2], file = process.env.DB_FILE || 'data.db';
if (!dir || !fs.existsSync(file)) { console.error('백업 폴더와 DB_FILE을 확인해 주세요.'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const target = path.join(dir, 'hj-dashboard-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.db');
const store = openStore(file); store.backupTo(target); store.close(); fs.chmodSync(target, 0o600);
fs.readdirSync(dir).filter((f) => /^hj-dashboard-[\d-]+\.db$/.test(f)).sort().slice(0, -14).forEach((f) => fs.unlinkSync(path.join(dir, f)));
console.log(target);
