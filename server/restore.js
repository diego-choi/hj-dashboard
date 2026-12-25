'use strict';
/* 사용법: node server/restore.js <hj-dashboard-backup.json>   서버를 멈춘 뒤 실행한다. 바꾸기 전 상태는 옆에 남긴다. */
const fs = require('node:fs');
const { openStore } = require('./store.js');
const { isState } = require('./game.js');
const file = process.env.DB_FILE || 'data.db';
const next = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (!isState(next)) { console.error('이 앱의 백업 파일이 아닙니다.'); process.exit(1); }
const store = openStore(file), before = `${file}.before-restore-${Date.now()}.json`;
fs.writeFileSync(before, JSON.stringify(store.state()), { mode: 0o600 });
// 기기에 남은 예전 화면보다 새 상태로 보이게 번호를 올린다.
next.rev = Math.max(next.rev, store.state().rev) + 1;
store.set('state', next); store.close();
console.log('복원했습니다. 이전 상태: ' + before);
