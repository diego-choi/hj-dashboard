'use strict';
process.env.TZ = 'Asia/Seoul';
const { openStore } = require('./store.js');
const { createApp } = require('./app.js');
const file = process.env.DB_FILE || 'data.db', port = Number(process.env.PORT || 8348);
const store = openStore(file);
const allowSetup = process.env.ALLOW_SETUP === '1';
if (!store.get('secrets') && !allowSetup) console.warn('비밀번호가 없습니다. node server/set-password.js 를 먼저 실행하세요.');
// 밖에서는 Caddy를 거쳐서만 들어온다.
const server = createApp(store, { allowSetup }).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { server.close(() => { store.close(); process.exit(0); }); server.closeAllConnections(); });
